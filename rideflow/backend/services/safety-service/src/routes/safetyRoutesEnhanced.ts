import { Router, Request, Response } from 'express';
import { enhancedSafetyService } from '../services/safetyServiceEnhanced';
import { emergencyService } from '../services/emergencyService';
import { z } from 'zod';
import { authenticate, requireAdmin, AuthenticatedRequest } from '../middleware/auth';
import {
  sosRateLimit,
  incidentRateLimit,
  tripShareRateLimit,
  verificationRateLimit,
  ipRateLimit,
} from '../middleware/rateLimit';

const router = Router();

// ============================================
// ENHANCED SOS ROUTES
// ============================================

const sosSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  address: z.string().optional(),
  rideId: z.string().optional(),
  alertType: z.enum(['EMERGENCY', 'ACCIDENT', 'HARASSMENT', 'THREAT', 'MEDICAL', 'VEHICLE_ISSUE', 'OTHER']).optional(),
  audioRecordingUrl: z.string().optional(),
  videoRecordingUrl: z.string().optional(),
  triggerRecording: z.boolean().optional(),
});

// POST /safety/sos - Trigger SOS alert with enhanced features
router.post('/sos', authenticate, sosRateLimit, async (req: Request, res: Response) => {
  try {
    const { userId, userType } = req as AuthenticatedRequest;
    const validated = sosSchema.parse(req.body);

    const alert = await enhancedSafetyService.triggerSOSEnhanced(
      userId,
      userType as any,
      { lat: validated.latitude, lng: validated.longitude, address: validated.address },
      {
        rideId: validated.rideId,
        alertType: validated.alertType as any,
        audioRecordingUrl: validated.audioRecordingUrl,
        videoRecordingUrl: validated.videoRecordingUrl,
        triggerRecording: validated.triggerRecording,
      }
    );

    res.status(201).json({
      success: true,
      message: 'SOS alert triggered. Emergency services have been notified.',
      data: alert,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /safety/sos/:id/location - Update SOS location (real-time tracking)
router.put('/sos/:id/location', authenticate, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { latitude, longitude, accuracy } = req.body;

    if (!latitude || !longitude) {
      return res.status(400).json({ success: false, error: 'latitude and longitude are required' });
    }

    await enhancedSafetyService.updateSOSLocation(id, {
      lat: latitude,
      lng: longitude,
      accuracy,
    });

    res.json({ success: true, message: 'Location updated' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/sos/:id/location-history - Get SOS location tracking history
router.get('/sos/:id/location-history', authenticate, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const history = await enhancedSafetyService.getSOSLocationHistory(id);

    res.json({ success: true, data: history });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/sos/:id/response - Get emergency response status
router.get('/sos/:id/response', authenticate, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const response = await enhancedSafetyService.getEmergencyResponse(id);

    res.json({ success: true, data: response });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /safety/sos/:id/acknowledge - Acknowledge SOS (admin/responder)
router.post('/sos/:id/acknowledge', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { responderId, responderType } = req.body;

    const alert = await enhancedSafetyService.acknowledgeSOSEnhanced(
      id,
      responderId || 'support-agent',
      responderType || 'SUPPORT'
    );

    res.json({ success: true, data: alert });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /safety/sos/:id/resolve - Resolve SOS (admin)
router.post('/sos/:id/resolve', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { notes, falseAlarm, responderId } = req.body;

    const alert = await enhancedSafetyService.resolveSOSEnhanced(id, {
      notes,
      falseAlarm,
      responderId,
    });

    res.json({ success: true, data: alert });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /safety/sos/:id/escalate - Escalate SOS (admin)
router.post('/sos/:id/escalate', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;

    const alert = await enhancedSafetyService.escalateSOSEnhanced(
      id,
      reason || 'Manual escalation by admin'
    );

    res.json({ success: true, data: alert });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/sos/active - Get active SOS alerts (admin)
router.get('/sos/active', requireAdmin, async (req: Request, res: Response) => {
  try {
    const alerts = await enhancedSafetyService.getActiveSOSAlerts();
    res.json({ success: true, data: alerts });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================
// ENHANCED TRIP SHARING ROUTES
// ============================================

const tripShareSchema = z.object({
  rideId: z.string(),
  recipients: z.array(z.object({
    name: z.string(),
    phone: z.string().optional(),
    email: z.string().email().optional(),
  })).min(1),
  shareLocation: z.boolean().optional(),
  shareETA: z.boolean().optional(),
  shareDriverInfo: z.boolean().optional(),
  shareVehicleInfo: z.boolean().optional(),
  expiresInHours: z.number().optional(),
  sendSMS: z.boolean().optional(),
  sendEmail: z.boolean().optional(),
  sendWhatsApp: z.boolean().optional(),
});

// POST /safety/trip-share - Create enhanced trip share
router.post('/trip-share', authenticate, tripShareRateLimit, async (req: Request, res: Response) => {
  try {
    const { userId } = req as AuthenticatedRequest;
    const validated = tripShareSchema.parse(req.body);

    const share = await enhancedSafetyService.createTripShareEnhanced(
      validated.rideId,
      userId,
      validated.recipients,
      {
        shareLocation: validated.shareLocation,
        shareETA: validated.shareETA,
        shareDriverInfo: validated.shareDriverInfo,
        shareVehicleInfo: validated.shareVehicleInfo,
        expiresInHours: validated.expiresInHours,
        sendSMS: validated.sendSMS,
        sendEmail: validated.sendEmail,
        sendWhatsApp: validated.sendWhatsApp,
      }
    );

    res.status(201).json({ success: true, data: share });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /safety/trip-share/:code/eta - Update trip ETA
router.put('/trip-share/:code/eta', authenticate, async (req: Request, res: Response) => {
  try {
    const { code } = req.params;
    const { minutes, arrivalTime } = req.body;

    if (!minutes || !arrivalTime) {
      return res.status(400).json({ success: false, error: 'minutes and arrivalTime are required' });
    }

    await enhancedSafetyService.updateTripETA(code, {
      minutes,
      arrivalTime: new Date(arrivalTime),
    });

    res.json({ success: true, message: 'ETA updated' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/trip-share/:code - Get shared trip (public with rate limiting)
router.get(
  '/trip-share/:code',
  ipRateLimit({ windowMs: 60000, maxRequests: 30 }),
  async (req: Request, res: Response) => {
    try {
      const { code } = req.params;
      const details = await enhancedSafetyService.getSharedTripDetails(code);

      // Record view with analytics
      await enhancedSafetyService.recordShareViewEnhanced(code, {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });

      res.json({ success: true, data: details });
    } catch (error: any) {
      res.status(404).json({ success: false, error: error.message });
    }
  }
);

// DELETE /safety/trip-share/:id - Stop trip sharing
router.delete('/trip-share/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await enhancedSafetyService.stopTripShare(id);
    res.json({ success: true, message: 'Trip sharing stopped' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================
// EMERGENCY CONTACTS ROUTES
// ============================================

const contactSchema = z.object({
  name: z.string(),
  phone: z.string(),
  email: z.string().email().optional(),
  relationship: z.string().optional(),
  isPrimary: z.boolean().optional(),
  notifyOnSOS: z.boolean().optional(),
  notifyOnTripStart: z.boolean().optional(),
});

// POST /safety/emergency-contacts - Add contact
router.post('/emergency-contacts', authenticate, async (req: Request, res: Response) => {
  try {
    const { userId, userType } = req as AuthenticatedRequest;
    const validated = contactSchema.parse(req.body);

    const contact = await enhancedSafetyService.addEmergencyContact(userId, userType as any, validated);
    res.status(201).json({ success: true, data: contact });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/emergency-contacts - Get contacts
router.get('/emergency-contacts', authenticate, async (req: Request, res: Response) => {
  try {
    const { userId, userType } = req as AuthenticatedRequest;
    const contacts = await enhancedSafetyService.getEmergencyContacts(userId, userType as any);
    res.json({ success: true, data: contacts });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// DELETE /safety/emergency-contacts/:id - Remove contact
router.delete('/emergency-contacts/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await enhancedSafetyService.removeEmergencyContact(id);
    res.json({ success: true, message: 'Contact removed' });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================
// DRIVER VERIFICATION ROUTES
// ============================================

// POST /safety/verification/initiate - Start verification
router.post('/verification/initiate', authenticate, verificationRateLimit, async (req: Request, res: Response) => {
  try {
    const { userId } = req as AuthenticatedRequest;
    const verification = await enhancedSafetyService.initiateDriverVerification(userId);
    res.status(201).json({ success: true, data: verification });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/verification/status - Get verification status
router.get('/verification/status', authenticate, async (req: Request, res: Response) => {
  try {
    const { userId } = req as AuthenticatedRequest;
    const status = await enhancedSafetyService.getDriverVerificationStatus(userId);
    res.json({ success: true, data: status });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /safety/verification/update - Update verification (admin)
router.put('/verification/update', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { driverId, ...updates } = req.body;
    if (!driverId) {
      return res.status(400).json({ success: false, error: 'driverId is required' });
    }

    const verification = await enhancedSafetyService.updateVerificationStatus(driverId, updates);
    res.json({ success: true, data: verification });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================
// ENHANCED INCIDENT REPORTING ROUTES
// ============================================

const incidentSchema = z.object({
  rideId: z.string().optional(),
  reportedUserId: z.string().optional(),
  reportedUserType: z.enum(['RIDER', 'DRIVER']).optional(),
  incidentType: z.enum([
    'HARASSMENT', 'ASSAULT', 'THEFT', 'ACCIDENT', 'UNSAFE_DRIVING',
    'INTOXICATION', 'FRAUD', 'PROPERTY_DAMAGE', 'DISCRIMINATION', 'OTHER'
  ]),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  description: z.string().min(10),
  location: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  photoUrls: z.array(z.string()).optional(),
  audioUrl: z.string().optional(),
  videoUrl: z.string().optional(),
});

// POST /safety/incidents - Report incident with Kafka events
router.post('/incidents', authenticate, incidentRateLimit, async (req: Request, res: Response) => {
  try {
    const { userId, userType } = req as AuthenticatedRequest;
    const validated = incidentSchema.parse(req.body);

    const report = await enhancedSafetyService.reportIncidentEnhanced(
      userId,
      userType as any,
      validated as any
    );

    res.status(201).json({ success: true, data: report });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ success: false, error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/incidents - Get user's incidents
router.get('/incidents', authenticate, async (req: Request, res: Response) => {
  try {
    const { userId, userType } = req as AuthenticatedRequest;
    const incidents = await enhancedSafetyService.getIncidentsByUser(userId, userType as any);
    res.json({ success: true, data: incidents });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// PUT /safety/incidents/:id/status - Update incident status (admin)
router.put('/incidents/:id/status', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, ...updates } = req.body;

    if (!status) {
      return res.status(400).json({ success: false, error: 'status is required' });
    }

    const incident = await enhancedSafetyService.updateIncidentStatus(id, status, updates);
    res.json({ success: true, data: incident });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================
// ENHANCED SAFETY SCORE ROUTES
// ============================================

// GET /safety/score - Get safety score
router.get('/score', authenticate, async (req: Request, res: Response) => {
  try {
    const { userId } = req as AuthenticatedRequest;
    const score = await enhancedSafetyService.getSafetyScore(userId);
    res.json({ success: true, data: score });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// POST /safety/score/calculate - Calculate safety score
router.post('/score/calculate', authenticate, async (req: Request, res: Response) => {
  try {
    const { userId, userType } = req as AuthenticatedRequest;

    let score: number;
    if (userType === 'DRIVER') {
      score = await enhancedSafetyService.calculateDriverSafetyScore(userId);
    } else {
      score = await enhancedSafetyService.calculateRiderSafetyScore(userId);
    }

    res.json({ success: true, data: { score, userType } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/trip/:rideId/risk-check - Check if trip is high-risk
router.get('/trip/:rideId/risk-check', authenticate, async (req: Request, res: Response) => {
  try {
    const { rideId } = req.params;
    const driverIdStr = req.query.driverId as string | undefined;
    const riderIdStr = req.query.riderId as string | undefined;

    if (!driverIdStr || !riderIdStr) {
      return res.status(400).json({ success: false, error: 'driverId and riderId are required' });
    }

    const isHighRisk = await enhancedSafetyService.isHighRiskTrip(
      rideId,
      driverIdStr,
      riderIdStr
    );

    res.json({ success: true, data: { isHighRisk } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// ============================================
// SAFETY ZONES ROUTES
// ============================================

// GET /safety/zones/check - Check if location is in safety zone
router.get('/zones/check', async (req: Request, res: Response) => {
  try {
    const latStr = req.query.lat as string | undefined;
    const lngStr = req.query.lng as string | undefined;
    if (!latStr || !lngStr) {
      return res.status(400).json({ success: false, error: 'lat and lng are required' });
    }

    const zone = await enhancedSafetyService.checkSafetyZone(parseFloat(latStr), parseFloat(lngStr));
    res.json({ success: true, data: { inZone: !!zone, zone } });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// GET /safety/zones/nearby - Get nearby safety zones
router.get('/zones/nearby', async (req: Request, res: Response) => {
  try {
    const latStr = req.query.lat as string | undefined;
    const lngStr = req.query.lng as string | undefined;
    const radiusStr = req.query.radius as string | undefined;
    if (!latStr || !lngStr) {
      return res.status(400).json({ success: false, error: 'lat and lng are required' });
    }

    const zones = await enhancedSafetyService.getNearbySafetyZones(
      parseFloat(latStr),
      parseFloat(lngStr),
      radiusStr ? parseFloat(radiusStr) : 5
    );

    res.json({ success: true, data: zones });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
