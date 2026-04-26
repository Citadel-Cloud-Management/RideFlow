import { SafetyService } from '../services/safetyService';
import { PrismaClient, UserType, AlertType, SOSStatus, Priority, IncidentType, Severity, ZoneType } from '@prisma/client';

// Mock Prisma
const mockPrisma = {
  sOSAlert: {
    create: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
  },
  sOSLog: {
    create: jest.fn(),
  },
  tripShare: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  shareRecipient: {
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  emergencyContact: {
    create: jest.fn(),
    findMany: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(),
  },
  driverVerification: {
    findUnique: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  incidentReport: {
    create: jest.fn(),
    update: jest.fn(),
    findMany: jest.fn(),
  },
  safetyScore: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
  },
  safetyZone: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
};

// Mock Redis
const mockRedis = {
  get: jest.fn(),
  set: jest.fn(),
  publish: jest.fn(),
};

jest.mock('@prisma/client', () => ({
  PrismaClient: jest.fn(() => mockPrisma),
  UserType: { RIDER: 'RIDER', DRIVER: 'DRIVER' },
  AlertType: { EMERGENCY: 'EMERGENCY', ACCIDENT: 'ACCIDENT', HARASSMENT: 'HARASSMENT', THREAT: 'THREAT', MEDICAL: 'MEDICAL', VEHICLE_ISSUE: 'VEHICLE_ISSUE', OTHER: 'OTHER' },
  SOSStatus: { ACTIVE: 'ACTIVE', ACKNOWLEDGED: 'ACKNOWLEDGED', RESPONDING: 'RESPONDING', RESOLVED: 'RESOLVED', FALSE_ALARM: 'FALSE_ALARM', ESCALATED: 'ESCALATED' },
  Priority: { LOW: 'LOW', MEDIUM: 'MEDIUM', HIGH: 'HIGH', CRITICAL: 'CRITICAL' },
  VerificationStatus: { PENDING: 'PENDING', IN_PROGRESS: 'IN_PROGRESS', VERIFIED: 'VERIFIED', REJECTED: 'REJECTED', EXPIRED: 'EXPIRED' },
  IncidentType: { HARASSMENT: 'HARASSMENT', ASSAULT: 'ASSAULT', THEFT: 'THEFT', ACCIDENT: 'ACCIDENT', UNSAFE_DRIVING: 'UNSAFE_DRIVING', INTOXICATION: 'INTOXICATION', FRAUD: 'FRAUD', PROPERTY_DAMAGE: 'PROPERTY_DAMAGE', DISCRIMINATION: 'DISCRIMINATION', OTHER: 'OTHER' },
  IncidentStatus: { OPEN: 'OPEN', INVESTIGATING: 'INVESTIGATING', PENDING_ACTION: 'PENDING_ACTION', RESOLVED: 'RESOLVED', CLOSED: 'CLOSED', ESCALATED: 'ESCALATED' },
  Severity: { LOW: 'LOW', MEDIUM: 'MEDIUM', HIGH: 'HIGH', CRITICAL: 'CRITICAL' },
  ZoneType: { HIGH_RISK: 'HIGH_RISK', SAFE_ZONE: 'SAFE_ZONE', AIRPORT: 'AIRPORT', HOSPITAL: 'HOSPITAL', SCHOOL: 'SCHOOL', RESTRICTED: 'RESTRICTED', PREMIUM: 'PREMIUM' },
}));

jest.mock('ioredis', () => {
  return jest.fn(() => mockRedis);
});

jest.mock('uuid', () => ({
  v4: jest.fn(() => 'mock-uuid-1234'),
}));

describe('SafetyService', () => {
  let safetyService: SafetyService;

  beforeEach(() => {
    jest.clearAllMocks();
    safetyService = new SafetyService();
  });

  // ===========================================
  // SOS ALERT TESTS
  // ===========================================
  describe('SOS Alerts', () => {
    const mockSOSAlert = {
      id: 'sos-123',
      userId: 'user-456',
      userType: 'RIDER' as UserType,
      latitude: 6.5244,
      longitude: 3.3792,
      address: '123 Lagos Street',
      alertType: 'EMERGENCY' as AlertType,
      status: 'ACTIVE' as SOSStatus,
      priority: 'CRITICAL' as Priority,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    describe('triggerSOS', () => {
      it('should create an SOS alert successfully', async () => {
        mockPrisma.sOSAlert.create.mockResolvedValue(mockSOSAlert);
        mockPrisma.sOSLog.create.mockResolvedValue({});
        mockPrisma.emergencyContact.findMany.mockResolvedValue([]);
        mockPrisma.sOSAlert.update.mockResolvedValue(mockSOSAlert);
        mockPrisma.safetyZone.findMany.mockResolvedValue([]);
        mockRedis.publish.mockResolvedValue(1);

        const result = await safetyService.triggerSOS(
          'user-456',
          UserType.RIDER,
          { lat: 6.5244, lng: 3.3792, address: '123 Lagos Street' }
        );

        expect(mockPrisma.sOSAlert.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            userId: 'user-456',
            userType: UserType.RIDER,
            latitude: 6.5244,
            longitude: 3.3792,
            alertType: AlertType.EMERGENCY,
            status: SOSStatus.ACTIVE,
            priority: Priority.CRITICAL,
          }),
        });
        expect(result).toBeDefined();
        expect(result.id).toBe('sos-123');
      });

      it('should create SOS alert with optional rideId', async () => {
        mockPrisma.sOSAlert.create.mockResolvedValue({ ...mockSOSAlert, rideId: 'ride-789' });
        mockPrisma.sOSLog.create.mockResolvedValue({});
        mockPrisma.emergencyContact.findMany.mockResolvedValue([]);
        mockPrisma.sOSAlert.update.mockResolvedValue(mockSOSAlert);
        mockPrisma.safetyZone.findMany.mockResolvedValue([]);
        mockRedis.publish.mockResolvedValue(1);

        const result = await safetyService.triggerSOS(
          'user-456',
          UserType.RIDER,
          { lat: 6.5244, lng: 3.3792 },
          { rideId: 'ride-789' }
        );

        expect(mockPrisma.sOSAlert.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            rideId: 'ride-789',
          }),
        });
      });

      it('should notify emergency contacts when SOS is triggered', async () => {
        const mockContacts = [
          { id: 'contact-1', name: 'John', phone: '+2341234567890', notifyOnSOS: true },
        ];

        mockPrisma.sOSAlert.create.mockResolvedValue(mockSOSAlert);
        mockPrisma.sOSLog.create.mockResolvedValue({});
        mockPrisma.emergencyContact.findMany.mockResolvedValue(mockContacts);
        mockPrisma.sOSAlert.update.mockResolvedValue({ ...mockSOSAlert, emergencyContactsNotified: true });
        mockPrisma.safetyZone.findMany.mockResolvedValue([]);
        mockRedis.publish.mockResolvedValue(1);

        await safetyService.triggerSOS(
          'user-456',
          UserType.RIDER,
          { lat: 6.5244, lng: 3.3792 }
        );

        expect(mockPrisma.emergencyContact.findMany).toHaveBeenCalledWith({
          where: { userId: 'user-456', userType: UserType.RIDER, notifyOnSOS: true },
        });
      });
    });

    describe('acknowledgeSOS', () => {
      it('should acknowledge an SOS alert', async () => {
        const acknowledgedAlert = { ...mockSOSAlert, status: SOSStatus.ACKNOWLEDGED };
        mockPrisma.sOSAlert.update.mockResolvedValue(acknowledgedAlert);
        mockPrisma.sOSLog.create.mockResolvedValue({});

        const result = await safetyService.acknowledgeSOS('sos-123', 'responder-1');

        expect(mockPrisma.sOSAlert.update).toHaveBeenCalledWith({
          where: { id: 'sos-123' },
          data: {
            status: SOSStatus.ACKNOWLEDGED,
            responderName: 'responder-1',
          },
        });
        expect(result.status).toBe(SOSStatus.ACKNOWLEDGED);
      });
    });

    describe('resolveSOS', () => {
      it('should resolve an SOS alert', async () => {
        const resolvedAlert = { ...mockSOSAlert, status: SOSStatus.RESOLVED };
        mockPrisma.sOSAlert.update.mockResolvedValue(resolvedAlert);
        mockPrisma.sOSLog.create.mockResolvedValue({});

        const result = await safetyService.resolveSOS('sos-123', { notes: 'Resolved successfully' });

        expect(mockPrisma.sOSAlert.update).toHaveBeenCalledWith({
          where: { id: 'sos-123' },
          data: expect.objectContaining({
            status: SOSStatus.RESOLVED,
            responseNotes: 'Resolved successfully',
          }),
        });
        expect(result.status).toBe(SOSStatus.RESOLVED);
      });

      it('should mark as false alarm when specified', async () => {
        const falseAlarmAlert = { ...mockSOSAlert, status: SOSStatus.FALSE_ALARM };
        mockPrisma.sOSAlert.update.mockResolvedValue(falseAlarmAlert);
        mockPrisma.sOSLog.create.mockResolvedValue({});
        mockPrisma.safetyScore.findUnique.mockResolvedValue({ userId: 'user-456', overallScore: 100, incidentScore: 100 });
        mockPrisma.safetyScore.update.mockResolvedValue({});

        const result = await safetyService.resolveSOS('sos-123', { notes: 'False alarm', falseAlarm: true });

        expect(result.status).toBe(SOSStatus.FALSE_ALARM);
      });
    });

    describe('getActiveSOSAlerts', () => {
      it('should return all active SOS alerts', async () => {
        const mockAlerts = [mockSOSAlert, { ...mockSOSAlert, id: 'sos-456' }];
        mockPrisma.sOSAlert.findMany.mockResolvedValue(mockAlerts);

        const result = await safetyService.getActiveSOSAlerts();

        expect(mockPrisma.sOSAlert.findMany).toHaveBeenCalledWith({
          where: {
            status: { in: [SOSStatus.ACTIVE, SOSStatus.ACKNOWLEDGED, SOSStatus.RESPONDING] },
          },
          orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
          include: { logs: { orderBy: { createdAt: 'desc' }, take: 5 } },
        });
        expect(result).toHaveLength(2);
      });
    });
  });

  // ===========================================
  // EMERGENCY CONTACTS TESTS
  // ===========================================
  describe('Emergency Contacts', () => {
    const mockContact = {
      id: 'contact-123',
      userId: 'user-456',
      userType: 'RIDER' as UserType,
      name: 'Jane Doe',
      phone: '+2341234567890',
      email: 'jane@example.com',
      relationship: 'Sister',
      isPrimary: true,
      notifyOnSOS: true,
      notifyOnTripStart: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    describe('addEmergencyContact', () => {
      it('should add an emergency contact', async () => {
        mockPrisma.emergencyContact.updateMany.mockResolvedValue({ count: 0 });
        mockPrisma.emergencyContact.create.mockResolvedValue(mockContact);

        const result = await safetyService.addEmergencyContact(
          'user-456',
          UserType.RIDER,
          {
            name: 'Jane Doe',
            phone: '+2341234567890',
            email: 'jane@example.com',
            relationship: 'Sister',
            isPrimary: true,
            notifyOnSOS: true,
          }
        );

        expect(mockPrisma.emergencyContact.create).toHaveBeenCalled();
        expect(result.name).toBe('Jane Doe');
      });

      it('should unset other primary contacts when adding a new primary', async () => {
        mockPrisma.emergencyContact.updateMany.mockResolvedValue({ count: 1 });
        mockPrisma.emergencyContact.create.mockResolvedValue(mockContact);

        await safetyService.addEmergencyContact(
          'user-456',
          UserType.RIDER,
          {
            name: 'Jane Doe',
            phone: '+2341234567890',
            isPrimary: true,
          }
        );

        expect(mockPrisma.emergencyContact.updateMany).toHaveBeenCalledWith({
          where: { userId: 'user-456', userType: UserType.RIDER, isPrimary: true },
          data: { isPrimary: false },
        });
      });
    });

    describe('getEmergencyContacts', () => {
      it('should return all emergency contacts for a user', async () => {
        const mockContacts = [mockContact, { ...mockContact, id: 'contact-456', name: 'John Doe' }];
        mockPrisma.emergencyContact.findMany.mockResolvedValue(mockContacts);

        const result = await safetyService.getEmergencyContacts('user-456', UserType.RIDER);

        expect(mockPrisma.emergencyContact.findMany).toHaveBeenCalledWith({
          where: { userId: 'user-456', userType: UserType.RIDER },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        });
        expect(result).toHaveLength(2);
      });
    });

    describe('removeEmergencyContact', () => {
      it('should remove an emergency contact', async () => {
        mockPrisma.emergencyContact.delete.mockResolvedValue(mockContact);

        await safetyService.removeEmergencyContact('contact-123');

        expect(mockPrisma.emergencyContact.delete).toHaveBeenCalledWith({
          where: { id: 'contact-123' },
        });
      });
    });
  });

  // ===========================================
  // INCIDENT REPORTING TESTS
  // ===========================================
  describe('Incident Reporting', () => {
    const mockIncident = {
      id: 'incident-123',
      reporterId: 'user-456',
      reporterType: 'RIDER' as UserType,
      incidentType: 'HARASSMENT' as IncidentType,
      severity: 'MEDIUM' as Severity,
      description: 'Driver was rude',
      status: 'OPEN',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    describe('reportIncident', () => {
      it('should create an incident report', async () => {
        mockPrisma.incidentReport.create.mockResolvedValue(mockIncident);
        mockRedis.publish.mockResolvedValue(1);

        const result = await safetyService.reportIncident(
          'user-456',
          UserType.RIDER,
          {
            incidentType: IncidentType.HARASSMENT,
            description: 'Driver was rude',
          }
        );

        expect(mockPrisma.incidentReport.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            reporterId: 'user-456',
            reporterType: UserType.RIDER,
            incidentType: IncidentType.HARASSMENT,
            description: 'Driver was rude',
          }),
        });
        expect(result.id).toBe('incident-123');
      });

      it('should auto-escalate critical incidents', async () => {
        const criticalIncident = { ...mockIncident, severity: Severity.CRITICAL };
        mockPrisma.incidentReport.create.mockResolvedValue(criticalIncident);
        mockPrisma.incidentReport.update.mockResolvedValue({ ...criticalIncident, status: 'ESCALATED' });
        mockRedis.publish.mockResolvedValue(1);

        await safetyService.reportIncident(
          'user-456',
          UserType.RIDER,
          {
            incidentType: IncidentType.ASSAULT,
            severity: Severity.CRITICAL,
            description: 'Physical assault occurred',
          }
        );

        expect(mockPrisma.incidentReport.update).toHaveBeenCalledWith({
          where: { id: 'incident-123' },
          data: expect.objectContaining({
            status: 'ESCALATED',
          }),
        });
      });
    });

    describe('getIncidentsByUser', () => {
      it('should return incidents for a user', async () => {
        const mockIncidents = [mockIncident];
        mockPrisma.incidentReport.findMany.mockResolvedValue(mockIncidents);

        const result = await safetyService.getIncidentsByUser('user-456', UserType.RIDER);

        expect(mockPrisma.incidentReport.findMany).toHaveBeenCalledWith({
          where: {
            OR: [
              { reporterId: 'user-456', reporterType: UserType.RIDER },
              { reportedUserId: 'user-456', reportedUserType: UserType.RIDER },
            ],
          },
          orderBy: { createdAt: 'desc' },
        });
        expect(result).toHaveLength(1);
      });
    });
  });

  // ===========================================
  // SAFETY ZONES TESTS
  // ===========================================
  describe('Safety Zones', () => {
    const mockZone = {
      id: 'zone-123',
      name: 'Airport Zone',
      zoneType: 'AIRPORT' as ZoneType,
      centerLat: 6.5774,
      centerLng: 3.3212,
      radiusMeters: 5000,
      isActive: true,
    };

    describe('checkSafetyZone', () => {
      it('should return zone when location is inside', async () => {
        mockPrisma.safetyZone.findMany.mockResolvedValue([mockZone]);

        const result = await safetyService.checkSafetyZone(6.5774, 3.3212);

        expect(result).toBeDefined();
        expect(result?.name).toBe('Airport Zone');
      });

      it('should return null when location is outside all zones', async () => {
        mockPrisma.safetyZone.findMany.mockResolvedValue([mockZone]);

        const result = await safetyService.checkSafetyZone(7.0, 4.0);

        expect(result).toBeNull();
      });
    });

    describe('createSafetyZone', () => {
      it('should create a new safety zone', async () => {
        mockPrisma.safetyZone.create.mockResolvedValue(mockZone);

        const result = await safetyService.createSafetyZone(
          'Airport Zone',
          ZoneType.AIRPORT,
          { lat: 6.5774, lng: 3.3212 },
          5000
        );

        expect(mockPrisma.safetyZone.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            name: 'Airport Zone',
            zoneType: ZoneType.AIRPORT,
            centerLat: 6.5774,
            centerLng: 3.3212,
            radiusMeters: 5000,
          }),
        });
        expect(result.name).toBe('Airport Zone');
      });
    });
  });

  // ===========================================
  // SAFETY SCORE TESTS
  // ===========================================
  describe('Safety Score', () => {
    const mockScore = {
      id: 'score-123',
      userId: 'user-456',
      userType: 'RIDER' as UserType,
      overallScore: 100,
      ratingScore: 100,
      incidentScore: 100,
      verificationScore: 80,
      incidentCount: 0,
    };

    describe('initializeSafetyScore', () => {
      it('should create a new safety score for a user', async () => {
        mockPrisma.safetyScore.findUnique.mockResolvedValue(null);
        mockPrisma.safetyScore.create.mockResolvedValue(mockScore);

        const result = await safetyService.initializeSafetyScore('user-456', UserType.RIDER);

        expect(mockPrisma.safetyScore.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            userId: 'user-456',
            userType: UserType.RIDER,
            overallScore: 100,
          }),
        });
      });

      it('should return existing score if already exists', async () => {
        mockPrisma.safetyScore.findUnique.mockResolvedValue(mockScore);

        const result = await safetyService.initializeSafetyScore('user-456', UserType.RIDER);

        expect(mockPrisma.safetyScore.create).not.toHaveBeenCalled();
        expect(result.overallScore).toBe(100);
      });
    });

    describe('getSafetyScore', () => {
      it('should return safety score for a user', async () => {
        mockPrisma.safetyScore.findUnique.mockResolvedValue(mockScore);

        const result = await safetyService.getSafetyScore('user-456');

        expect(mockPrisma.safetyScore.findUnique).toHaveBeenCalledWith({
          where: { userId: 'user-456' },
        });
        expect(result?.overallScore).toBe(100);
      });
    });

    describe('adjustSafetyScore', () => {
      it('should decrease score for negative adjustment', async () => {
        mockPrisma.safetyScore.findUnique.mockResolvedValue(mockScore);
        mockPrisma.safetyScore.update.mockResolvedValue({ ...mockScore, overallScore: 90, incidentScore: 90 });

        const result = await safetyService.adjustSafetyScore(
          'user-456',
          UserType.RIDER,
          -10,
          'Incident reported'
        );

        expect(mockPrisma.safetyScore.update).toHaveBeenCalledWith({
          where: { userId: 'user-456' },
          data: expect.objectContaining({
            overallScore: 90,
          }),
        });
      });

      it('should not allow score below 0', async () => {
        mockPrisma.safetyScore.findUnique.mockResolvedValue({ ...mockScore, overallScore: 5 });
        mockPrisma.safetyScore.update.mockResolvedValue({ ...mockScore, overallScore: 0 });

        await safetyService.adjustSafetyScore(
          'user-456',
          UserType.RIDER,
          -10,
          'Multiple incidents'
        );

        expect(mockPrisma.safetyScore.update).toHaveBeenCalledWith({
          where: { userId: 'user-456' },
          data: expect.objectContaining({
            overallScore: 0,
          }),
        });
      });
    });
  });
});
