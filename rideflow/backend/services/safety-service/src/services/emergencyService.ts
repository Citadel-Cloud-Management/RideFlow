import { PrismaClient, SOSAlert, UserType } from '@prisma/client';
import Redis from 'ioredis';
import { KafkaProducer } from '../config/kafka';
import { logger } from '../config/logger';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

export interface EmergencyResponse {
  id: string;
  alertId: string;
  responderType: 'EMERGENCY_CONTACT' | 'SECURITY_TEAM' | 'LOCAL_AUTHORITIES';
  responderId?: string;
  status: 'NOTIFIED' | 'ACKNOWLEDGED' | 'EN_ROUTE' | 'ON_SCENE' | 'COMPLETED';
  estimatedArrivalTime?: Date;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export class EmergencyService {
  private kafkaProducer: KafkaProducer;

  constructor() {
    this.kafkaProducer = new KafkaProducer();
  }

  /**
   * Notify emergency contacts via SMS/Push notifications
   * Sends immediate alerts to all registered emergency contacts
   */
  async notifyEmergencyContacts(sosAlert: SOSAlert): Promise<{
    notified: number;
    failed: number;
    contactIds: string[];
  }> {
    try {
      // Get all emergency contacts for this user
      const contacts = await prisma.emergencyContact.findMany({
        where: {
          userId: sosAlert.userId,
          userType: sosAlert.userType,
          notifyOnSOS: true,
        },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
      });

      if (contacts.length === 0) {
        logger.info({ userId: sosAlert.userId, alertId: sosAlert.id }, 'No emergency contacts found for user');
        return { notified: 0, failed: 0, contactIds: [] };
      }

      let notified = 0;
      let failed = 0;
      const contactIds: string[] = [];

      // Parallel notification to all contacts
      await Promise.allSettled(
        contacts.map(async (contact) => {
          try {
            // Send SMS
            if (contact.phone) {
              await this.sendEmergencySMS(contact.phone, {
                contactName: contact.name,
                userName: sosAlert.userId,
                location: {
                  lat: sosAlert.latitude,
                  lng: sosAlert.longitude,
                  address: sosAlert.address,
                },
                alertType: sosAlert.alertType,
                alertId: sosAlert.id,
              });
            }

            // Send Push Notification
            await this.sendPushNotification(contact.id, {
              title: 'EMERGENCY ALERT',
              body: `${contact.name}, your emergency contact has triggered an SOS alert. Tap to view location.`,
              data: {
                type: 'SOS_ALERT',
                alertId: sosAlert.id,
                location: {
                  lat: sosAlert.latitude,
                  lng: sosAlert.longitude,
                },
              },
            });

            // Send Email if available
            if (contact.email) {
              await this.sendEmergencyEmail(contact.email, {
                contactName: contact.name,
                userName: sosAlert.userId,
                location: {
                  lat: sosAlert.latitude,
                  lng: sosAlert.longitude,
                  address: sosAlert.address,
                },
                alertType: sosAlert.alertType,
                alertId: sosAlert.id,
                trackingUrl: `${process.env.APP_URL}/emergency/${sosAlert.id}`,
              });
            }

            notified++;
            contactIds.push(contact.id);

            // Log successful notification
            await this.logEmergencyResponse({
              alertId: sosAlert.id,
              responderType: 'EMERGENCY_CONTACT',
              responderId: contact.id,
              status: 'NOTIFIED',
            });
          } catch (error) {
            logger.error({ err: error, contactId: contact.id, alertId: sosAlert.id }, 'Failed to notify emergency contact');
            failed++;
          }
        })
      );

      // Update SOS alert
      await prisma.sOSAlert.update({
        where: { id: sosAlert.id },
        data: {
          emergencyContactsNotified: notified > 0,
        },
      });

      return { notified, failed, contactIds };
    } catch (error) {
      logger.error({ err: error, alertId: sosAlert.id }, 'Error notifying emergency contacts');
      throw error;
    }
  }

  /**
   * Notify local authorities (Mock integration)
   * In production, this would integrate with emergency services API
   */
  async notifyLocalAuthorities(sosAlert: SOSAlert): Promise<{
    success: boolean;
    referenceNumber?: string;
    estimatedResponse?: number;
  }> {
    try {
      // Mock integration with local emergency services
      // In production, integrate with:
      // - 911/999/112 API
      // - Local police department dispatch system
      // - Emergency services coordination platform

      const referenceNumber = `EMG-${Date.now()}-${sosAlert.id.substring(0, 8)}`;

      // Log authority notification
      await this.logEmergencyResponse({
        alertId: sosAlert.id,
        responderType: 'LOCAL_AUTHORITIES',
        status: 'NOTIFIED',
        notes: `Reference: ${referenceNumber}`,
      });

      // Update SOS alert
      await prisma.sOSAlert.update({
        where: { id: sosAlert.id },
        data: {
          policeNotified: true,
        },
      });

      // Store in Redis for real-time tracking
      await redis.setex(
        `emergency:authority:${referenceNumber}`,
        3600 * 24, // 24 hours
        JSON.stringify({
          alertId: sosAlert.id,
          status: 'DISPATCHED',
          estimatedResponse: 8, // minutes
          location: {
            lat: sosAlert.latitude,
            lng: sosAlert.longitude,
          },
          timestamp: new Date(),
        })
      );

      // Publish event
      await this.kafkaProducer.publish('safety.sos.authorities_notified', {
        alertId: sosAlert.id,
        referenceNumber,
        location: {
          lat: sosAlert.latitude,
          lng: sosAlert.longitude,
        },
        timestamp: new Date(),
      });

      logger.info(
        { alertId: sosAlert.id, referenceNumber, mock: true },
        'Local authorities notified for SOS alert'
      );

      return {
        success: true,
        referenceNumber,
        estimatedResponse: 8, // minutes
      };
    } catch (error) {
      logger.error({ err: error, alertId: sosAlert.id }, 'Error notifying local authorities');
      throw error;
    }
  }

  /**
   * Dispatch internal security team
   * Notifies RideFlow's internal security/safety response team
   */
  async dispatchSecurityTeam(sosAlert: SOSAlert): Promise<{
    success: boolean;
    assignedAgents: string[];
    estimatedArrival?: number;
  }> {
    try {
      // Get available security agents
      const availableAgents = await this.getAvailableSecurityAgents(
        sosAlert.latitude,
        sosAlert.longitude
      );

      if (availableAgents.length === 0) {
        logger.warn({ alertId: sosAlert.id, latitude: sosAlert.latitude, longitude: sosAlert.longitude }, 'No security agents available, escalating to authorities');
        await this.notifyLocalAuthorities(sosAlert);
        return { success: false, assignedAgents: [] };
      }

      // Assign closest agents
      const assignedAgents = availableAgents.slice(0, 2); // Assign 2 agents

      // Notify assigned agents
      await Promise.all(
        assignedAgents.map(async (agent) => {
          await this.sendSecurityDispatchNotification(agent.id, {
            alertId: sosAlert.id,
            priority: sosAlert.priority,
            location: {
              lat: sosAlert.latitude,
              lng: sosAlert.longitude,
              address: sosAlert.address,
            },
            alertType: sosAlert.alertType,
            userType: sosAlert.userType,
          });

          // Log dispatch
          await this.logEmergencyResponse({
            alertId: sosAlert.id,
            responderType: 'SECURITY_TEAM',
            responderId: agent.id,
            status: 'EN_ROUTE',
            notes: `Agent ${agent.name} dispatched`,
          });

          // Mark agent as assigned
          await redis.setex(
            `security:agent:${agent.id}:assigned`,
            3600, // 1 hour
            sosAlert.id
          );
        })
      );

      // Calculate ETA
      const closestAgent = assignedAgents[0];
      const estimatedArrival = closestAgent.estimatedMinutes || 15;

      // Publish event
      await this.kafkaProducer.publish('safety.sos.security_dispatched', {
        alertId: sosAlert.id,
        agentIds: assignedAgents.map((a) => a.id),
        estimatedArrival,
        timestamp: new Date(),
      });

      return {
        success: true,
        assignedAgents: assignedAgents.map((a) => a.id),
        estimatedArrival,
      };
    } catch (error) {
      logger.error({ err: error, alertId: sosAlert.id }, 'Error dispatching security team');
      throw error;
    }
  }

  /**
   * Get emergency response status for an alert
   * Tracks all responses: contacts, security, authorities
   */
  async getEmergencyResponse(alertId: string): Promise<{
    alert: SOSAlert | null;
    responses: EmergencyResponse[];
    timeline: any[];
    status: string;
  }> {
    try {
      // Get alert details
      const alert = await prisma.sOSAlert.findUnique({
        where: { id: alertId },
        include: {
          logs: {
            orderBy: { createdAt: 'desc' },
          },
        },
      });

      if (!alert) {
        throw new Error('Alert not found');
      }

      // Get emergency responses from Redis
      const responseKeys = await redis.keys(`emergency:response:${alertId}:*`);
      const responses: EmergencyResponse[] = [];

      for (const key of responseKeys) {
        const data = await redis.get(key);
        if (data) {
          responses.push(JSON.parse(data));
        }
      }

      // Build timeline from logs
      const timeline = alert.logs.map((log) => ({
        timestamp: log.createdAt,
        action: log.action,
        performedBy: log.performedBy,
        notes: log.notes,
      }));

      // Add response events to timeline
      responses.forEach((response) => {
        timeline.push({
          timestamp: response.createdAt,
          action: `${response.responderType}_${response.status}`,
          performedBy: response.responderId || response.responderType,
          notes: response.notes ?? null,
        });
      });

      // Sort timeline chronologically
      timeline.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

      return {
        alert,
        responses,
        timeline,
        status: alert.status,
      };
    } catch (error) {
      logger.error({ err: error, alertId }, 'Error getting emergency response');
      throw error;
    }
  }

  /**
   * Track real-time location during active SOS
   * Updates location every few seconds for emergency responders
   */
  async updateSOSLocation(
    alertId: string,
    location: { lat: number; lng: number; accuracy?: number }
  ): Promise<void> {
    try {
      const locationData = {
        lat: location.lat,
        lng: location.lng,
        accuracy: location.accuracy || 10,
        timestamp: new Date(),
      };

      // Store in Redis with short TTL for real-time tracking
      await redis.setex(
        `sos:${alertId}:location:current`,
        60, // 1 minute TTL
        JSON.stringify(locationData)
      );

      // Also append to location history
      await redis.lpush(
        `sos:${alertId}:location:history`,
        JSON.stringify(locationData)
      );

      // Keep only last 100 locations
      await redis.ltrim(`sos:${alertId}:location:history`, 0, 99);

      // Publish location update event
      await this.kafkaProducer.publish('safety.sos.location_update', {
        alertId,
        location: locationData,
      });
    } catch (error) {
      logger.error({ err: error, alertId, location }, 'Error updating SOS location');
    }
  }

  /**
   * Get location tracking history for an SOS alert
   */
  async getSOSLocationHistory(alertId: string): Promise<any[]> {
    try {
      const history = await redis.lrange(`sos:${alertId}:location:history`, 0, -1);
      return history.map((item) => JSON.parse(item));
    } catch (error) {
      logger.error({ err: error, alertId }, 'Error getting SOS location history');
      return [];
    }
  }

  // ============================================
  // PRIVATE HELPER METHODS
  // ============================================

  private async sendEmergencySMS(
    phone: string,
    data: {
      contactName: string;
      userName: string;
      location: { lat: number; lng: number; address?: string | null };
      alertType: string;
      alertId: string;
    }
  ): Promise<void> {
    // Integration with Twilio or other SMS provider
    const message = `🚨 EMERGENCY ALERT

${data.contactName}, your contact ${data.userName} has triggered an SOS alert.

Type: ${data.alertType}
Location: ${data.location.address || `${data.location.lat}, ${data.location.lng}`}

Track live: ${process.env.APP_URL}/emergency/${data.alertId}

Please check on them immediately or call emergency services.`;

    logger.info({ phone: phone.slice(-4).padStart(phone.length, '*'), alertId: data.alertId, alertType: data.alertType }, 'Sending emergency SMS notification');

    // In production, use Twilio:
    // await twilioClient.messages.create({
    //   body: message,
    //   to: phone,
    //   from: process.env.TWILIO_PHONE_NUMBER,
    // });
  }

  private async sendPushNotification(
    contactId: string,
    notification: {
      title: string;
      body: string;
      data: any;
    }
  ): Promise<void> {
    // Integration with Firebase Cloud Messaging or other push service
    logger.info({ contactId, notificationType: notification.data?.type }, 'Sending push notification to emergency contact');

    // Publish to Kafka for notification service
    await this.kafkaProducer.publish('notifications.push', {
      recipientId: contactId,
      ...notification,
    });
  }

  private async sendEmergencyEmail(
    email: string,
    data: {
      contactName: string;
      userName: string;
      location: { lat: number; lng: number; address?: string | null };
      alertType: string;
      alertId: string;
      trackingUrl: string;
    }
  ): Promise<void> {
    logger.info({ email: email.replace(/(.{2}).*(@.*)/, '$1***$2'), alertId: data.alertId, alertType: data.alertType }, 'Sending emergency email notification');

    // Publish to Kafka for notification service
    await this.kafkaProducer.publish('notifications.email', {
      to: email,
      subject: 'EMERGENCY ALERT - Immediate Action Required',
      template: 'emergency_alert',
      data,
    });
  }

  private async sendSecurityDispatchNotification(
    agentId: string,
    data: {
      alertId: string;
      priority: string;
      location: { lat: number; lng: number; address?: string | null };
      alertType: string;
      userType: UserType;
    }
  ): Promise<void> {
    logger.info({ agentId, alertId: data.alertId, priority: data.priority, alertType: data.alertType }, 'Dispatching security agent');

    // Publish to Kafka for notification service
    await this.kafkaProducer.publish('notifications.security_dispatch', {
      agentId,
      ...data,
    });
  }

  private async getAvailableSecurityAgents(
    lat: number,
    lng: number
  ): Promise<Array<{ id: string; name: string; estimatedMinutes: number }>> {
    // In production, query security agents from database
    // Filter by:
    // - Currently on duty
    // - Not already assigned to another alert
    // - Within reasonable distance

    const mockAgents = [
      { id: 'agent-001', name: 'Security Agent 1', lat: lat + 0.01, lng: lng + 0.01 },
      { id: 'agent-002', name: 'Security Agent 2', lat: lat - 0.01, lng: lng - 0.01 },
      { id: 'agent-003', name: 'Security Agent 3', lat: lat + 0.02, lng: lng + 0.02 },
    ];

    // Check availability
    const available = [];
    for (const agent of mockAgents) {
      const isAssigned = await redis.get(`security:agent:${agent.id}:assigned`);
      if (!isAssigned) {
        // Calculate approximate distance and time
        const distanceKm = this.calculateDistance(lat, lng, agent.lat, agent.lng);
        const estimatedMinutes = Math.ceil(distanceKm * 3); // Rough estimate: 3 min per km

        available.push({
          id: agent.id,
          name: agent.name,
          estimatedMinutes,
        });
      }
    }

    // Sort by estimated time
    return available.sort((a, b) => a.estimatedMinutes - b.estimatedMinutes);
  }

  private calculateDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const R = 6371; // Earth's radius in km
    const dLat = this.toRad(lat2 - lat1);
    const dLng = this.toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRad(lat1)) *
        Math.cos(this.toRad(lat2)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  private toRad(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  private async logEmergencyResponse(
    response: Partial<EmergencyResponse> & { alertId: string }
  ): Promise<void> {
    const responseData: EmergencyResponse = {
      id: `resp-${Date.now()}`,
      alertId: response.alertId,
      responderType: response.responderType || 'EMERGENCY_CONTACT',
      responderId: response.responderId,
      status: response.status || 'NOTIFIED',
      notes: response.notes,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Store in Redis
    await redis.setex(
      `emergency:response:${response.alertId}:${responseData.id}`,
      3600 * 24, // 24 hours
      JSON.stringify(responseData)
    );
  }
}

export const emergencyService = new EmergencyService();
