import { PrismaClient, UserType, AlertType, SOSStatus, Priority, IncidentType, IncidentStatus, Severity, ZoneType, RiskLevel } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import Redis from 'ioredis';
import * as geolib from 'geolib';
import { emergencyService } from './emergencyService';
import { kafkaProducer, SAFETY_TOPICS } from '../config/kafka';
import { SafetyService as BaseSafetyService } from './safetyService';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

/**
 * Enhanced Safety Service with new features:
 * - Integrated emergency responder system
 * - Real-time location tracking during SOS
 * - Escalation workflows
 * - Enhanced trip sharing
 * - Safety scoring
 * - Kafka event publishing
 */
export class EnhancedSafetyService extends BaseSafetyService {

  // ============================================
  // ENHANCED SOS OPERATIONS
  // ============================================

  /**
   * Enhanced SOS trigger with full escalation workflow
   */
  async triggerSOSEnhanced(
    userId: string,
    userType: UserType,
    location: { lat: number; lng: number; address?: string },
    options: {
      rideId?: string;
      alertType?: AlertType;
      audioRecordingUrl?: string;
      videoRecordingUrl?: string;
      triggerRecording?: boolean;
    } = {}
  ): Promise<any> {
    // Create SOS alert
    const alert = await prisma.sOSAlert.create({
      data: {
        userId,
        userType,
        rideId: options.rideId,
        latitude: location.lat,
        longitude: location.lng,
        address: location.address,
        alertType: options.alertType || AlertType.EMERGENCY,
        status: SOSStatus.ACTIVE,
        priority: Priority.CRITICAL,
        audioRecordingUrl: options.audioRecordingUrl,
        videoRecordingUrl: options.videoRecordingUrl,
      },
    });

    // Log SOS trigger
    await this.logSOSAction(alert.id, 'SOS_TRIGGERED', 'System', `SOS triggered by ${userType}`);

    // Publish SOS triggered event
    await kafkaProducer.publish(SAFETY_TOPICS.SOS_TRIGGERED, {
      alertId: alert.id,
      userId,
      userType,
      location,
      alertType: alert.alertType,
      priority: alert.priority,
      startRecording: options.triggerRecording !== false,
    });

    // Start real-time location tracking
    await this.startSOSLocationTracking(alert.id);

    // ESCALATION WORKFLOW
    // Step 1: Notify emergency contacts
    const contactsResult = await emergencyService.notifyEmergencyContacts(alert);
    console.log(`Emergency contacts notified: ${contactsResult.notified}`);

    // Step 2: Dispatch security team (if available)
    const securityResult = await emergencyService.dispatchSecurityTeam(alert);

    // Step 3: Check if in high-risk zone - auto-escalate
    const zone = await this.checkSafetyZone(location.lat, location.lng);
    if (zone?.zoneType === ZoneType.HIGH_RISK) {
      await this.escalateSOSEnhanced(alert.id, 'Location in high-risk zone - auto-escalating to authorities');
    }

    // Step 4: If no security team available and critical, notify authorities
    if (!securityResult.success && alert.priority === Priority.CRITICAL) {
      await this.escalateSOSEnhanced(alert.id, 'No security team available - escalating to authorities');
    }

    // Update safety score for SOS trigger
    await this.incrementSOSCount(userId, userType);

    return {
      ...alert,
      contactsNotified: contactsResult.notified,
      securityDispatched: securityResult.success,
      trackingEnabled: true,
    };
  }

  /**
   * Enhanced SOS acknowledgment with Kafka events
   */
  async acknowledgeSOSEnhanced(alertId: string, responderId: string, responderType: string): Promise<any> {
    const alert = await prisma.sOSAlert.update({
      where: { id: alertId },
      data: {
        status: SOSStatus.ACKNOWLEDGED,
        respondedAt: new Date(),
        responderName: responderId,
      },
    });

    await this.logSOSAction(alertId, 'ACKNOWLEDGED', responderId, `Alert acknowledged by ${responderType}`);

    // Publish acknowledgment event
    await kafkaProducer.publish(SAFETY_TOPICS.SOS_ACKNOWLEDGED, {
      alertId,
      responderId,
      responderType,
      timestamp: new Date(),
    });

    return alert;
  }

  /**
   * Enhanced SOS resolution with Kafka events
   */
  async resolveSOSEnhanced(
    alertId: string,
    resolution: {
      notes: string;
      falseAlarm?: boolean;
      responderId?: string;
    }
  ): Promise<any> {
    const alert = await prisma.sOSAlert.update({
      where: { id: alertId },
      data: {
        status: resolution.falseAlarm ? SOSStatus.FALSE_ALARM : SOSStatus.RESOLVED,
        resolvedAt: new Date(),
        responseNotes: resolution.notes,
      },
    });

    await this.logSOSAction(
      alertId,
      resolution.falseAlarm ? 'MARKED_FALSE_ALARM' : 'RESOLVED',
      resolution.responderId || 'System',
      resolution.notes
    );

    // Stop location tracking
    await this.stopSOSLocationTracking(alertId);

    // Update safety score
    if (resolution.falseAlarm) {
      await this.adjustSafetyScore(alert.userId, alert.userType, -5, 'False SOS alarm');
    }

    // Publish resolution event
    await kafkaProducer.publish(SAFETY_TOPICS.SOS_RESOLVED, {
      alertId,
      status: alert.status,
      falseAlarm: resolution.falseAlarm,
      timestamp: new Date(),
    });

    return alert;
  }

  /**
   * Enhanced SOS escalation with authority notification
   */
  async escalateSOSEnhanced(alertId: string, reason: string): Promise<any> {
    const alert = await prisma.sOSAlert.update({
      where: { id: alertId },
      data: {
        status: SOSStatus.ESCALATED,
        priority: Priority.CRITICAL,
      },
    });

    await this.logSOSAction(alertId, 'ESCALATED', 'System', reason);

    // Notify local authorities
    const authorityResult = await emergencyService.notifyLocalAuthorities(alert);

    // Publish escalation event
    await kafkaProducer.publish(SAFETY_TOPICS.SOS_ESCALATED, {
      alertId,
      reason,
      authorityNotified: authorityResult.success,
      referenceNumber: authorityResult.referenceNumber,
      timestamp: new Date(),
    });

    return {
      ...alert,
      authorityNotified: authorityResult.success,
      referenceNumber: authorityResult.referenceNumber,
    };
  }

  /**
   * Update SOS location in real-time
   */
  async updateSOSLocation(
    alertId: string,
    location: { lat: number; lng: number; accuracy?: number }
  ): Promise<void> {
    await emergencyService.updateSOSLocation(alertId, location);

    // Publish location update event
    await kafkaProducer.publish(SAFETY_TOPICS.SOS_LOCATION_UPDATE, {
      alertId,
      location,
      timestamp: new Date(),
    });
  }

  /**
   * Get SOS location history
   */
  async getSOSLocationHistory(alertId: string): Promise<any[]> {
    return emergencyService.getSOSLocationHistory(alertId);
  }

  /**
   * Get complete emergency response status
   */
  async getEmergencyResponse(alertId: string): Promise<any> {
    return emergencyService.getEmergencyResponse(alertId);
  }

  // ============================================
  // ENHANCED TRIP SHARING
  // ============================================

  /**
   * Enhanced trip sharing with real-time updates
   */
  async createTripShareEnhanced(
    rideId: string,
    riderId: string,
    recipients: Array<{ name: string; phone?: string; email?: string }>,
    options: {
      shareLocation?: boolean;
      shareETA?: boolean;
      shareDriverInfo?: boolean;
      shareVehicleInfo?: boolean;
      expiresInHours?: number;
      sendSMS?: boolean;
      sendEmail?: boolean;
      sendWhatsApp?: boolean;
    } = {}
  ): Promise<any> {
    const shareCode = this.generateShareCode();
    const shareUrl = `${process.env.APP_URL}/track/${shareCode}`;
    const expiresAt = new Date(Date.now() + (options.expiresInHours || 24) * 60 * 60 * 1000);

    const tripShare = await prisma.tripShare.create({
      data: {
        rideId,
        riderId,
        shareCode,
        shareUrl,
        shareLocation: options.shareLocation !== false,
        shareETA: options.shareETA !== false,
        shareDriverInfo: options.shareDriverInfo !== false,
        shareVehicleInfo: options.shareVehicleInfo !== false,
        expiresAt,
        recipients: {
          create: recipients.map(r => ({
            name: r.name,
            phone: r.phone,
            email: r.email,
          })),
        },
      },
      include: { recipients: true },
    });

    // Notify recipients based on preferences
    for (const recipient of tripShare.recipients) {
      if (options.sendSMS !== false && recipient.phone) {
        await this.sendTripShareSMSEnhanced(recipient.phone, recipient.name, shareUrl, rideId);
      }
      if (options.sendEmail !== false && recipient.email) {
        await this.sendTripShareEmailEnhanced(recipient.email, recipient.name, shareUrl, rideId);
      }
      if (options.sendWhatsApp && recipient.phone) {
        await this.sendTripShareWhatsApp(recipient.phone, recipient.name, shareUrl);
      }

      await prisma.shareRecipient.update({
        where: { id: recipient.id },
        data: { notifiedAt: new Date() },
      });
    }

    // Enable real-time tracking
    await redis.setex(
      `trip:share:${shareCode}:active`,
      options.expiresInHours! * 3600 || 24 * 3600,
      JSON.stringify({ rideId, riderId })
    );

    // Publish trip shared event
    await kafkaProducer.publish(SAFETY_TOPICS.TRIP_SHARED, {
      shareId: tripShare.id,
      rideId,
      riderId,
      recipientCount: recipients.length,
      timestamp: new Date(),
    });

    return tripShare;
  }

  /**
   * Update trip ETA for shared recipients
   */
  async updateTripETA(shareCode: string, eta: { minutes: number; arrivalTime: Date }): Promise<void> {
    // Store ETA in Redis
    await redis.setex(
      `trip:share:${shareCode}:eta`,
      300, // 5 minutes TTL
      JSON.stringify(eta)
    );

    // Notify recipients of ETA update
    const share = await prisma.tripShare.findUnique({
      where: { shareCode },
      include: { recipients: true },
    });

    if (share && share.shareETA) {
      for (const recipient of share.recipients) {
        if (recipient.phone) {
          await this.sendETAUpdateSMS(recipient.phone, recipient.name, eta);
        }
      }
    }
  }

  /**
   * Enhanced trip share viewing with analytics
   */
  async recordShareViewEnhanced(shareCode: string, viewerInfo?: { ip?: string; userAgent?: string }): Promise<void> {
    await prisma.shareRecipient.updateMany({
      where: { tripShare: { shareCode } },
      data: {
        viewedAt: new Date(),
        viewCount: { increment: 1 },
      },
    });

    // Publish view event
    await kafkaProducer.publish(SAFETY_TOPICS.TRIP_SHARE_VIEWED, {
      shareCode,
      viewerInfo,
      timestamp: new Date(),
    });
  }

  // ============================================
  // SAFETY SCORING ENHANCEMENTS
  // ============================================

  /**
   * Calculate safety score for drivers
   */
  async calculateDriverSafetyScore(driverId: string): Promise<number> {
    const score = await prisma.safetyScore.findUnique({
      where: { userId: driverId },
    });

    if (!score) {
      return 100; // Default for new drivers
    }

    // Get additional metrics
    const incidents = await prisma.incidentReport.count({
      where: {
        reportedUserId: driverId,
        reportedUserType: UserType.DRIVER,
        status: { in: ['RESOLVED', 'CLOSED'] },
      },
    });

    const sosAlerts = await prisma.sOSAlert.count({
      where: {
        userId: driverId,
        userType: UserType.DRIVER,
      },
    });

    const verification = await prisma.driverVerification.findUnique({
      where: { driverId },
    });

    // Calculate weighted score
    let finalScore = 100;

    // Deduct for incidents (max -40 points)
    finalScore -= Math.min(incidents * 5, 40);

    // Deduct for SOS alerts (max -20 points)
    finalScore -= Math.min(sosAlerts * 3, 20);

    // Verification bonus (up to +10 points)
    if (verification?.isEligibleToDrive) {
      finalScore += 10;
    }

    // Rating component (30% weight)
    finalScore = finalScore * 0.7 + (score.ratingScore * 0.3);

    // Ensure score is between 0-100
    finalScore = Math.max(0, Math.min(100, finalScore));

    // Update cached score
    await redis.setex(`safety:score:${driverId}`, 3600, finalScore.toString());

    // Update database
    await prisma.safetyScore.update({
      where: { userId: driverId },
      data: {
        overallScore: finalScore,
        lastCalculated: new Date(),
      },
    });

    // Publish score update event
    await kafkaProducer.publish(SAFETY_TOPICS.SAFETY_SCORE_UPDATED, {
      userId: driverId,
      userType: UserType.DRIVER,
      score: finalScore,
      timestamp: new Date(),
    });

    return finalScore;
  }

  /**
   * Calculate safety score for riders
   */
  async calculateRiderSafetyScore(riderId: string): Promise<number> {
    const score = await prisma.safetyScore.findUnique({
      where: { userId: riderId },
    });

    if (!score) {
      return 100; // Default for new riders
    }

    // Get additional metrics
    const incidents = await prisma.incidentReport.count({
      where: {
        reportedUserId: riderId,
        reportedUserType: UserType.RIDER,
        status: { in: ['RESOLVED', 'CLOSED'] },
      },
    });

    const compliments = score.complimentCount || 0;

    // Calculate weighted score
    let finalScore = 100;

    // Deduct for incidents (max -50 points)
    finalScore -= Math.min(incidents * 8, 50);

    // Add for compliments (max +10 points)
    finalScore += Math.min(compliments * 2, 10);

    // Rating component (40% weight)
    finalScore = finalScore * 0.6 + (score.ratingScore * 0.4);

    // Ensure score is between 0-100
    finalScore = Math.max(0, Math.min(100, finalScore));

    // Update cached score
    await redis.setex(`safety:score:${riderId}`, 3600, finalScore.toString());

    // Update database
    await prisma.safetyScore.update({
      where: { userId: riderId },
      data: {
        overallScore: finalScore,
        lastCalculated: new Date(),
      },
    });

    // Publish score update event
    await kafkaProducer.publish(SAFETY_TOPICS.SAFETY_SCORE_UPDATED, {
      userId: riderId,
      userType: UserType.RIDER,
      score: finalScore,
      timestamp: new Date(),
    });

    return finalScore;
  }

  /**
   * Flag high-risk trips proactively
   */
  async flagHighRiskTrip(
    rideId: string,
    driverId: string,
    riderId: string,
    reason: string
  ): Promise<void> {
    // Store high-risk flag
    await redis.setex(
      `trip:highrisk:${rideId}`,
      3600 * 4, // 4 hours
      JSON.stringify({
        driverId,
        riderId,
        reason,
        flaggedAt: new Date(),
      })
    );

    // Notify safety team
    await kafkaProducer.publish('safety.trip.high_risk_flagged', {
      rideId,
      driverId,
      riderId,
      reason,
      timestamp: new Date(),
    });

    console.log(`High-risk trip flagged: ${rideId} - ${reason}`);
  }

  /**
   * Check if trip is high-risk
   */
  async isHighRiskTrip(rideId: string, driverId: string, riderId: string): Promise<boolean> {
    // Check cached flag
    const cached = await redis.get(`trip:highrisk:${rideId}`);
    if (cached) return true;

    // Check driver and rider safety scores
    const driverScore = await this.getSafetyScore(driverId);
    const riderScore = await this.getSafetyScore(riderId);

    if (!driverScore || !riderScore) return false;

    // Flag if either score is below threshold
    if (driverScore.overallScore < 50 || riderScore.overallScore < 50) {
      await this.flagHighRiskTrip(
        rideId,
        driverId,
        riderId,
        `Low safety score - Driver: ${driverScore.overallScore}, Rider: ${riderScore.overallScore}`
      );
      return true;
    }

    return false;
  }

  // ============================================
  // INCIDENT REPORTING WITH KAFKA
  // ============================================

  /**
   * Enhanced incident reporting with Kafka events
   */
  async reportIncidentEnhanced(
    reporterId: string,
    reporterType: UserType,
    incident: {
      rideId?: string;
      reportedUserId?: string;
      reportedUserType?: UserType;
      incidentType: IncidentType;
      severity?: Severity;
      description: string;
      location?: string;
      latitude?: number;
      longitude?: number;
      photoUrls?: string[];
      audioUrl?: string;
      videoUrl?: string;
    }
  ): Promise<any> {
    const report = await prisma.incidentReport.create({
      data: {
        reporterId,
        reporterType,
        rideId: incident.rideId,
        reportedUserId: incident.reportedUserId,
        reportedUserType: incident.reportedUserType,
        incidentType: incident.incidentType,
        severity: incident.severity || Severity.MEDIUM,
        description: incident.description,
        location: incident.location,
        latitude: incident.latitude,
        longitude: incident.longitude,
        photoUrls: incident.photoUrls || [],
        audioUrl: incident.audioUrl,
        videoUrl: incident.videoUrl,
        status: IncidentStatus.OPEN,
      },
    });

    // Auto-escalate critical incidents
    if (incident.severity === Severity.CRITICAL ||
        (incident.incidentType === IncidentType.ASSAULT || incident.incidentType === IncidentType.HARASSMENT)) {
      await this.escalateIncidentEnhanced(report.id);
    }

    // Update safety scores
    if (incident.reportedUserId) {
      await this.adjustSafetyScore(
        incident.reportedUserId,
        incident.reportedUserType!,
        -this.getIncidentPenalty(incident.incidentType),
        `Incident reported: ${incident.incidentType}`
      );
    }

    // Publish incident event
    await kafkaProducer.publish(SAFETY_TOPICS.INCIDENT_REPORTED, {
      reportId: report.id,
      reporterId,
      reportedUserId: incident.reportedUserId,
      incidentType: incident.incidentType,
      severity: incident.severity,
      timestamp: new Date(),
    });

    return report;
  }

  /**
   * Enhanced incident escalation
   */
  async escalateIncidentEnhanced(incidentId: string): Promise<any> {
    const incident = await prisma.incidentReport.update({
      where: { id: incidentId },
      data: {
        status: IncidentStatus.ESCALATED,
        severity: Severity.CRITICAL,
      },
    });

    // Publish escalation event
    await kafkaProducer.publish(SAFETY_TOPICS.INCIDENT_ESCALATED, {
      incidentId,
      incidentType: incident.incidentType,
      severity: incident.severity,
      timestamp: new Date(),
    });

    return incident;
  }

  // ============================================
  // PRIVATE HELPER METHODS
  // ============================================

  private async startSOSLocationTracking(alertId: string): Promise<void> {
    await redis.setex(`sos:${alertId}:tracking`, 3600, 'active');
  }

  private async stopSOSLocationTracking(alertId: string): Promise<void> {
    await redis.del(`sos:${alertId}:tracking`);
  }

  private async incrementSOSCount(userId: string, userType: UserType): Promise<void> {
    const score = await prisma.safetyScore.findUnique({
      where: { userId },
    });

    if (score) {
      await prisma.safetyScore.update({
        where: { userId },
        data: {
          sosCount: { increment: 1 },
        },
      });
    }
  }

  private async sendTripShareSMSEnhanced(phone: string, name: string, shareUrl: string, rideId: string): Promise<void> {
    const message = `Hi ${name}! Someone is sharing their trip with you. Track them here: ${shareUrl} (Ride: ${rideId})`;
    console.log(`[SMS] To: ${phone}, Message: ${message}`);
  }

  private async sendTripShareEmailEnhanced(email: string, name: string, shareUrl: string, rideId: string): Promise<void> {
    console.log(`[Email] To: ${email}, ShareUrl: ${shareUrl}, Ride: ${rideId}`);
  }

  private async sendTripShareWhatsApp(phone: string, name: string, shareUrl: string): Promise<void> {
    // WhatsApp Business API integration
    console.log(`[WhatsApp] To: ${phone}, ShareUrl: ${shareUrl}`);
    // In production, use WhatsApp Business API
  }

  private async sendETAUpdateSMS(phone: string, name: string, eta: { minutes: number; arrivalTime: Date }): Promise<void> {
    const message = `Hi ${name}! Trip ETA update: Arriving in ${eta.minutes} minutes at ${eta.arrivalTime.toLocaleTimeString()}`;
    console.log(`[SMS] To: ${phone}, Message: ${message}`);
  }
}

export const enhancedSafetyService = new EnhancedSafetyService();
