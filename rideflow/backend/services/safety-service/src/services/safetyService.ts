import { PrismaClient, UserType, AlertType, SOSStatus, Priority, VerificationStatus, IncidentType, IncidentStatus, Severity, ZoneType, RiskLevel } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import Redis from 'ioredis';
import * as geolib from 'geolib';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

export class SafetyService {
  // ============================================
  // SOS ALERT OPERATIONS
  // ============================================

  async triggerSOS(
    userId: string,
    userType: UserType,
    location: { lat: number; lng: number; address?: string },
    options: {
      rideId?: string;
      alertType?: AlertType;
      audioRecordingUrl?: string;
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
      },
    });

    // Log SOS trigger
    await this.logSOSAction(alert.id, 'SOS_TRIGGERED', 'System', `SOS triggered by ${userType}`);

    // Notify emergency contacts
    await this.notifyEmergencyContacts(userId, userType, alert);

    // Notify safety team
    await this.notifySafetyTeam(alert);

    // Check if in high-risk zone and escalate if needed
    const zone = await this.checkSafetyZone(location.lat, location.lng);
    if (zone?.zoneType === ZoneType.HIGH_RISK) {
      await this.escalateSOS(alert.id, 'Location in high-risk zone');
    }

    // Start recording (would trigger mobile app)
    await this.publishEvent('sos_triggered', {
      alertId: alert.id,
      userId,
      userType,
      location,
      startRecording: true,
    });

    return alert;
  }

  async acknowledgeSOS(alertId: string, responderId: string): Promise<any> {
    const alert = await prisma.sOSAlert.update({
      where: { id: alertId },
      data: {
        status: SOSStatus.ACKNOWLEDGED,
        responderName: responderId,
      },
    });

    await this.logSOSAction(alertId, 'ACKNOWLEDGED', responderId, 'Alert acknowledged');

    return alert;
  }

  async resolveSOS(alertId: string, resolution: { notes: string; falseAlarm?: boolean }): Promise<any> {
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
      'System',
      resolution.notes
    );

    // Update safety score
    if (resolution.falseAlarm) {
      await this.adjustSafetyScore(alert.userId, alert.userType, -5, 'False SOS alarm');
    }

    return alert;
  }

  async escalateSOS(alertId: string, reason: string): Promise<any> {
    const alert = await prisma.sOSAlert.update({
      where: { id: alertId },
      data: {
        status: SOSStatus.ESCALATED,
        priority: Priority.CRITICAL,
      },
    });

    await this.logSOSAction(alertId, 'ESCALATED', 'System', reason);

    // Notify police/authorities
    await this.notifyAuthorities(alert);

    return alert;
  }

  async getActiveSOSAlerts(): Promise<any[]> {
    return prisma.sOSAlert.findMany({
      where: {
        status: { in: [SOSStatus.ACTIVE, SOSStatus.ACKNOWLEDGED, SOSStatus.RESPONDING] },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
      include: { logs: { orderBy: { createdAt: 'desc' }, take: 5 } },
    });
  }

  protected async logSOSAction(sosAlertId: string, action: string, performedBy: string, notes: string): Promise<void> {
    await prisma.sOSLog.create({
      data: { sosAlertId, action, performedBy, notes },
    });
  }

  private async notifyEmergencyContacts(userId: string, userType: UserType, alert: any): Promise<void> {
    const contacts = await prisma.emergencyContact.findMany({
      where: { userId, userType, notifyOnSOS: true },
    });

    for (const contact of contacts) {
      await this.sendEmergencySMS(
        contact.phone,
        `EMERGENCY: ${contact.name}, your contact has triggered an SOS alert. ` +
        `Location: ${alert.address || `${alert.latitude},${alert.longitude}`}. ` +
        `Please check on them immediately.`
      );
    }

    await prisma.sOSAlert.update({
      where: { id: alert.id },
      data: { emergencyContactsNotified: contacts.length > 0 },
    });
  }

  private async notifySafetyTeam(alert: any): Promise<void> {
    await this.publishEvent('safety_alert', {
      type: 'SOS',
      alertId: alert.id,
      priority: alert.priority,
      location: { lat: alert.latitude, lng: alert.longitude },
    });
  }

  private async notifyAuthorities(alert: any): Promise<void> {
    // Would integrate with local emergency services API
    await prisma.sOSAlert.update({
      where: { id: alert.id },
      data: { policeNotified: true },
    });

    await this.publishEvent('police_notified', {
      alertId: alert.id,
      location: { lat: alert.latitude, lng: alert.longitude },
    });
  }

  // ============================================
  // TRIP SHARING
  // ============================================

  async createTripShare(
    rideId: string,
    riderId: string,
    recipients: Array<{ name: string; phone?: string; email?: string }>,
    options: {
      shareLocation?: boolean;
      shareETA?: boolean;
      shareDriverInfo?: boolean;
      shareVehicleInfo?: boolean;
      expiresInHours?: number;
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

    // Notify recipients
    for (const recipient of tripShare.recipients) {
      if (recipient.phone) {
        await this.sendTripShareSMS(recipient.phone, recipient.name, shareUrl);
      }
      if (recipient.email) {
        await this.sendTripShareEmail(recipient.email, recipient.name, shareUrl);
      }

      await prisma.shareRecipient.update({
        where: { id: recipient.id },
        data: { notifiedAt: new Date() },
      });
    }

    return tripShare;
  }

  async getSharedTripDetails(shareCode: string): Promise<any> {
    const share = await prisma.tripShare.findUnique({
      where: { shareCode },
      include: { recipients: true },
    });

    if (!share || !share.isActive || new Date() > share.expiresAt) {
      throw new Error('Trip share link is invalid or expired');
    }

    // Get ride details based on sharing settings
    const rideDetails: any = { shareCode };

    if (share.shareLocation) {
      // Would fetch real-time location from ride service
      rideDetails.currentLocation = await this.getRideLocation(share.rideId);
    }

    if (share.shareETA) {
      rideDetails.eta = await this.getRideETA(share.rideId);
    }

    if (share.shareDriverInfo) {
      rideDetails.driver = await this.getDriverBasicInfo(share.rideId);
    }

    if (share.shareVehicleInfo) {
      rideDetails.vehicle = await this.getVehicleInfo(share.rideId);
    }

    return rideDetails;
  }

  async recordShareView(shareCode: string): Promise<void> {
    await prisma.shareRecipient.updateMany({
      where: { tripShare: { shareCode } },
      data: {
        viewedAt: new Date(),
        viewCount: { increment: 1 },
      },
    });
  }

  async stopTripShare(shareId: string): Promise<void> {
    await prisma.tripShare.update({
      where: { id: shareId },
      data: { isActive: false },
    });
  }

  protected generateShareCode(): string {
    return uuidv4().replace(/-/g, '').substring(0, 12).toUpperCase();
  }

  // ============================================
  // EMERGENCY CONTACTS
  // ============================================

  async addEmergencyContact(
    userId: string,
    userType: UserType,
    contact: {
      name: string;
      phone: string;
      email?: string;
      relationship?: string;
      isPrimary?: boolean;
      notifyOnSOS?: boolean;
      notifyOnTripStart?: boolean;
    }
  ): Promise<any> {
    // If setting as primary, unset other primary
    if (contact.isPrimary) {
      await prisma.emergencyContact.updateMany({
        where: { userId, userType, isPrimary: true },
        data: { isPrimary: false },
      });
    }

    return prisma.emergencyContact.create({
      data: {
        userId,
        userType,
        ...contact,
      },
    });
  }

  async getEmergencyContacts(userId: string, userType: UserType): Promise<any[]> {
    return prisma.emergencyContact.findMany({
      where: { userId, userType },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
  }

  async removeEmergencyContact(contactId: string): Promise<void> {
    await prisma.emergencyContact.delete({ where: { id: contactId } });
  }

  // ============================================
  // DRIVER VERIFICATION
  // ============================================

  async initiateDriverVerification(driverId: string): Promise<any> {
    const existing = await prisma.driverVerification.findUnique({
      where: { driverId },
    });

    if (existing) return existing;

    return prisma.driverVerification.create({
      data: { driverId },
    });
  }

  async updateVerificationStatus(
    driverId: string,
    updates: {
      backgroundCheckStatus?: VerificationStatus;
      criminalRecordStatus?: VerificationStatus;
      criminalRecordClear?: boolean;
      licenseVerified?: boolean;
      licenseNumber?: string;
      licenseExpiry?: Date;
      identityVerified?: boolean;
      identityDocType?: string;
      identityDocNumber?: string;
      vehicleVerified?: boolean;
      vehicleInspectionDate?: Date;
      vehicleInsuranceExpiry?: Date;
      photoVerified?: boolean;
      photoMatchScore?: number;
    }
  ): Promise<any> {
    const verification = await prisma.driverVerification.update({
      where: { driverId },
      data: updates,
    });

    // Check if all verifications complete
    await this.evaluateDriverEligibility(driverId);

    return verification;
  }

  async evaluateDriverEligibility(driverId: string): Promise<any> {
    const verification = await prisma.driverVerification.findUnique({
      where: { driverId },
    });

    if (!verification) throw new Error('Verification not found');

    const isEligible =
      verification.backgroundCheckStatus === VerificationStatus.VERIFIED &&
      verification.criminalRecordClear === true &&
      verification.licenseVerified === true &&
      verification.identityVerified === true &&
      verification.vehicleVerified === true &&
      verification.photoVerified === true;

    // Calculate risk score
    let riskScore = 0;
    if (verification.backgroundCheckStatus === VerificationStatus.VERIFIED) riskScore += 25;
    if (verification.criminalRecordClear) riskScore += 25;
    if (verification.photoMatchScore && verification.photoMatchScore > 0.9) riskScore += 25;
    if (verification.vehicleVerified) riskScore += 25;

    let riskLevel: RiskLevel = RiskLevel.MEDIUM;
    if (riskScore >= 90) riskLevel = RiskLevel.LOW;
    else if (riskScore >= 70) riskLevel = RiskLevel.MEDIUM;
    else if (riskScore >= 50) riskLevel = RiskLevel.HIGH;
    else riskLevel = RiskLevel.CRITICAL;

    const updatedVerification = await prisma.driverVerification.update({
      where: { driverId },
      data: {
        overallStatus: isEligible ? VerificationStatus.VERIFIED : VerificationStatus.IN_PROGRESS,
        isEligibleToDrive: isEligible,
        riskScore,
        riskLevel,
      },
    });

    // Initialize safety score for new verified drivers
    if (isEligible) {
      await this.initializeSafetyScore(driverId, UserType.DRIVER);
    }

    return updatedVerification;
  }

  async getDriverVerificationStatus(driverId: string): Promise<any> {
    return prisma.driverVerification.findUnique({
      where: { driverId },
    });
  }

  // ============================================
  // INCIDENT REPORTING
  // ============================================

  async reportIncident(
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
        incident.incidentType === IncidentType.ASSAULT || incident.incidentType === IncidentType.HARASSMENT) {
      await this.escalateIncident(report.id);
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

    // Notify safety team
    await this.publishEvent('incident_reported', {
      reportId: report.id,
      type: incident.incidentType,
      severity: incident.severity,
    });

    return report;
  }

  async updateIncidentStatus(
    incidentId: string,
    status: IncidentStatus,
    updates: {
      assignedTo?: string;
      resolution?: string;
      driverSuspended?: boolean;
      riderBanned?: boolean;
      refundIssued?: boolean;
      compensationAmount?: number;
    } = {}
  ): Promise<any> {
    return prisma.incidentReport.update({
      where: { id: incidentId },
      data: {
        status,
        ...updates,
        resolvedAt: status === IncidentStatus.RESOLVED || status === IncidentStatus.CLOSED
          ? new Date()
          : undefined,
      },
    });
  }

  async escalateIncident(incidentId: string): Promise<any> {
    return prisma.incidentReport.update({
      where: { id: incidentId },
      data: {
        status: IncidentStatus.ESCALATED,
        severity: Severity.CRITICAL,
      },
    });
  }

  async getIncidentsByUser(userId: string, userType: UserType): Promise<any[]> {
    return prisma.incidentReport.findMany({
      where: {
        OR: [
          { reporterId: userId, reporterType: userType },
          { reportedUserId: userId, reportedUserType: userType },
        ],
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  protected getIncidentPenalty(incidentType: IncidentType): number {
    const penalties: Record<IncidentType, number> = {
      HARASSMENT: 20,
      ASSAULT: 50,
      THEFT: 30,
      ACCIDENT: 15,
      UNSAFE_DRIVING: 10,
      INTOXICATION: 40,
      FRAUD: 25,
      PROPERTY_DAMAGE: 15,
      DISCRIMINATION: 20,
      OTHER: 5,
    };
    return penalties[incidentType] || 10;
  }

  // ============================================
  // SAFETY SCORES
  // ============================================

  async initializeSafetyScore(userId: string, userType: UserType): Promise<any> {
    const existing = await prisma.safetyScore.findUnique({
      where: { userId },
    });

    if (existing) return existing;

    return prisma.safetyScore.create({
      data: {
        userId,
        userType,
        overallScore: 100,
        ratingScore: 100,
        incidentScore: 100,
        verificationScore: userType === UserType.DRIVER ? 100 : 80,
      },
    });
  }

  async adjustSafetyScore(
    userId: string,
    userType: UserType,
    adjustment: number,
    reason: string
  ): Promise<any> {
    let score = await prisma.safetyScore.findUnique({
      where: { userId },
    });

    if (!score) {
      score = await this.initializeSafetyScore(userId, userType);
    }

    if (!score) {
      throw new Error('Failed to initialize safety score');
    }

    const newScore = Math.max(0, Math.min(100, score.overallScore + adjustment));

    return prisma.safetyScore.update({
      where: { userId },
      data: {
        overallScore: newScore,
        incidentScore: adjustment < 0
          ? Math.max(0, score.incidentScore + adjustment)
          : score.incidentScore,
        incidentCount: adjustment < 0
          ? { increment: 1 }
          : score.incidentCount,
        lastCalculated: new Date(),
      },
    });
  }

  async getSafetyScore(userId: string): Promise<any> {
    return prisma.safetyScore.findUnique({
      where: { userId },
    });
  }

  async recalculateSafetyScore(userId: string): Promise<any> {
    const score = await prisma.safetyScore.findUnique({
      where: { userId },
    });

    if (!score) throw new Error('Safety score not found');

    // Factor in various components
    const incidentWeight = 0.3;
    const ratingWeight = 0.3;
    const verificationWeight = 0.2;
    const complimentWeight = 0.2;

    const complimentBonus = Math.min(10, score.complimentCount * 0.5);

    const newOverallScore =
      score.incidentScore * incidentWeight +
      score.ratingScore * ratingWeight +
      score.verificationScore * verificationWeight +
      (100 + complimentBonus) * complimentWeight;

    return prisma.safetyScore.update({
      where: { userId },
      data: {
        overallScore: Math.min(100, newOverallScore),
        lastCalculated: new Date(),
      },
    });
  }

  // ============================================
  // SAFETY ZONES
  // ============================================

  async checkSafetyZone(lat: number, lng: number): Promise<any | null> {
    const zones = await prisma.safetyZone.findMany({
      where: { isActive: true },
    });

    for (const zone of zones) {
      const isInZone = geolib.isPointWithinRadius(
        { latitude: lat, longitude: lng },
        { latitude: zone.centerLat, longitude: zone.centerLng },
        zone.radiusMeters
      );

      if (isInZone) return zone;
    }

    return null;
  }

  async getNearbySafetyZones(lat: number, lng: number, radiusKm: number = 5): Promise<any[]> {
    const zones = await prisma.safetyZone.findMany({
      where: { isActive: true },
    });

    return zones.filter(zone => {
      const distance = geolib.getDistance(
        { latitude: lat, longitude: lng },
        { latitude: zone.centerLat, longitude: zone.centerLng }
      );
      return distance <= radiusKm * 1000;
    });
  }

  async createSafetyZone(
    name: string,
    zoneType: ZoneType,
    center: { lat: number; lng: number },
    radiusMeters: number,
    options: {
      description?: string;
      alertOnEntry?: boolean;
      alertOnExit?: boolean;
      requireVerification?: boolean;
      surgeMultiplier?: number;
    } = {}
  ): Promise<any> {
    return prisma.safetyZone.create({
      data: {
        name,
        zoneType,
        centerLat: center.lat,
        centerLng: center.lng,
        radiusMeters,
        ...options,
      },
    });
  }

  // ============================================
  // HELPERS
  // ============================================

  private async sendEmergencySMS(phone: string, message: string): Promise<void> {
    // Would integrate with SMS provider (Twilio)
    console.log(`[SMS] To: ${phone}, Message: ${message}`);
    await this.publishEvent('sms_sent', { phone, type: 'emergency' });
  }

  protected async sendTripShareSMS(phone: string, name: string, shareUrl: string): Promise<void> {
    const message = `Hi ${name}! Someone is sharing their trip with you. Track them here: ${shareUrl}`;
    await this.sendEmergencySMS(phone, message);
  }

  protected async sendTripShareEmail(email: string, name: string, shareUrl: string): Promise<void> {
    // Would integrate with email provider
    console.log(`[Email] To: ${email}, ShareUrl: ${shareUrl}`);
  }

  private async getRideLocation(rideId: string): Promise<{ lat: number; lng: number } | null> {
    // Would fetch from ride service
    const cached = await redis.get(`ride:${rideId}:location`);
    return cached ? JSON.parse(cached) : null;
  }

  private async getRideETA(rideId: string): Promise<{ minutes: number; arrivalTime: string } | null> {
    const cached = await redis.get(`ride:${rideId}:eta`);
    return cached ? JSON.parse(cached) : null;
  }

  private async getDriverBasicInfo(rideId: string): Promise<any> {
    // Would fetch from driver service
    return { name: 'Driver', rating: 4.8 };
  }

  private async getVehicleInfo(rideId: string): Promise<any> {
    // Would fetch from driver service
    return { make: 'Toyota', model: 'Camry', color: 'Black', plate: 'ABC123' };
  }

  private async publishEvent(event: string, data: any): Promise<void> {
    await redis.publish('safety_events', JSON.stringify({ event, data, timestamp: new Date() }));
  }
}

export const safetyService = new SafetyService();
