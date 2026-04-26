import { Router, Request, Response, NextFunction } from 'express';
import { safetyService } from '../services/safetyService';
import { z } from 'zod';

const router = Router();

// Middleware to extract user info
const extractUser = (req: Request, res: Response, next: NextFunction) => {
  const userId = (req as any).user?.id || req.headers['x-user-id'] as string;
  const userType = req.headers['x-user-type'] as string || 'RIDER';
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  (req as any).userId = userId;
  (req as any).userType = userType;
  next();
};

// ============================================
// SOS ROUTES
// ============================================

const sosSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  address: z.string().optional(),
  rideId: z.string().optional(),
  alertType: z.enum(['EMERGENCY', 'ACCIDENT', 'HARASSMENT', 'THREAT', 'MEDICAL', 'VEHICLE_ISSUE', 'OTHER']).optional(),
  audioRecordingUrl: z.string().optional(),
});

// POST /safety/sos - Trigger SOS alert
router.post('/sos', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const userType = (req as any).userType;
    const validated = sosSchema.parse(req.body);

    const alert = await safetyService.triggerSOS(
      userId,
      userType as any,
      { lat: validated.latitude, lng: validated.longitude, address: validated.address },
      {
        rideId: validated.rideId,
        alertType: validated.alertType as any,
        audioRecordingUrl: validated.audioRecordingUrl,
      }
    );

    res.status(201).json({ success: true, data: alert });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// POST /safety/sos/:id/acknowledge - Acknowledge SOS (admin)
router.post('/sos/:id/acknowledge', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { responderId } = req.body;

    const alert = await safetyService.acknowledgeSOS(id, responderId || 'support-agent');
    res.json({ success: true, data: alert });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /safety/sos/:id/resolve - Resolve SOS (admin)
router.post('/sos/:id/resolve', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { notes, falseAlarm } = req.body;

    const alert = await safetyService.resolveSOS(id, { notes, falseAlarm });
    res.json({ success: true, data: alert });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /safety/sos/active - Get active SOS alerts (admin)
router.get('/sos/active', async (req: Request, res: Response) => {
  try {
    const alerts = await safetyService.getActiveSOSAlerts();
    res.json({ success: true, data: alerts });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// TRIP SHARING ROUTES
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
});

// POST /safety/trip-share - Create trip share
router.post('/trip-share', extractUser, async (req: Request, res: Response) => {
  try {
    const riderId = (req as any).userId;
    const validated = tripShareSchema.parse(req.body);

    const share = await safetyService.createTripShare(
      validated.rideId,
      riderId,
      validated.recipients,
      {
        shareLocation: validated.shareLocation,
        shareETA: validated.shareETA,
        shareDriverInfo: validated.shareDriverInfo,
        shareVehicleInfo: validated.shareVehicleInfo,
        expiresInHours: validated.expiresInHours,
      }
    );

    res.status(201).json({ success: true, data: share });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// GET /safety/trip-share/:code - Get shared trip (public)
router.get('/trip-share/:code', async (req: Request, res: Response) => {
  try {
    const { code } = req.params;
    const details = await safetyService.getSharedTripDetails(code);

    // Record view
    await safetyService.recordShareView(code);

    res.json({ success: true, data: details });
  } catch (error: any) {
    res.status(404).json({ error: error.message });
  }
});

// DELETE /safety/trip-share/:id - Stop trip sharing
router.delete('/trip-share/:id', extractUser, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await safetyService.stopTripShare(id);
    res.json({ success: true, message: 'Trip sharing stopped' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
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
router.post('/emergency-contacts', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const userType = (req as any).userType;
    const validated = contactSchema.parse(req.body);

    const contact = await safetyService.addEmergencyContact(userId, userType as any, validated);
    res.status(201).json({ success: true, data: contact });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// GET /safety/emergency-contacts - Get contacts
router.get('/emergency-contacts', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const userType = (req as any).userType;
    const contacts = await safetyService.getEmergencyContacts(userId, userType as any);
    res.json({ success: true, data: contacts });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /safety/emergency-contacts/:id - Remove contact
router.delete('/emergency-contacts/:id', extractUser, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await safetyService.removeEmergencyContact(id);
    res.json({ success: true, message: 'Contact removed' });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// DRIVER VERIFICATION ROUTES
// ============================================

// POST /safety/verification/initiate - Start verification
router.post('/verification/initiate', extractUser, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).userId;
    const verification = await safetyService.initiateDriverVerification(driverId);
    res.status(201).json({ success: true, data: verification });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /safety/verification/status - Get verification status
router.get('/verification/status', extractUser, async (req: Request, res: Response) => {
  try {
    const driverId = (req as any).userId;
    const status = await safetyService.getDriverVerificationStatus(driverId);
    res.json({ success: true, data: status });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /safety/verification/update - Update verification (admin)
router.put('/verification/update', async (req: Request, res: Response) => {
  try {
    const { driverId, ...updates } = req.body;
    if (!driverId) {
      return res.status(400).json({ error: 'driverId is required' });
    }

    const verification = await safetyService.updateVerificationStatus(driverId, updates);
    res.json({ success: true, data: verification });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// INCIDENT REPORTING ROUTES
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

// POST /safety/incidents - Report incident
router.post('/incidents', extractUser, async (req: Request, res: Response) => {
  try {
    const reporterId = (req as any).userId;
    const reporterType = (req as any).userType;
    const validated = incidentSchema.parse(req.body);

    const report = await safetyService.reportIncident(
      reporterId,
      reporterType as any,
      validated as any
    );

    res.status(201).json({ success: true, data: report });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// GET /safety/incidents - Get user's incidents
router.get('/incidents', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const userType = (req as any).userType;
    const incidents = await safetyService.getIncidentsByUser(userId, userType as any);
    res.json({ success: true, data: incidents });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /safety/incidents/:id/status - Update incident status (admin)
router.put('/incidents/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, ...updates } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'status is required' });
    }

    const incident = await safetyService.updateIncidentStatus(id, status, updates);
    res.json({ success: true, data: incident });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// SAFETY SCORE ROUTES
// ============================================

// GET /safety/score - Get safety score
router.get('/score', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const score = await safetyService.getSafetyScore(userId);
    res.json({ success: true, data: score });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /safety/score/recalculate - Recalculate score
router.post('/score/recalculate', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const score = await safetyService.recalculateSafetyScore(userId);
    res.json({ success: true, data: score });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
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
      return res.status(400).json({ error: 'lat and lng are required' });
    }

    const zone = await safetyService.checkSafetyZone(parseFloat(latStr), parseFloat(lngStr));
    res.json({ success: true, data: { inZone: !!zone, zone } });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /safety/zones/nearby - Get nearby safety zones
router.get('/zones/nearby', async (req: Request, res: Response) => {
  try {
    const latStr = req.query.lat as string | undefined;
    const lngStr = req.query.lng as string | undefined;
    const radiusStr = req.query.radius as string | undefined;
    if (!latStr || !lngStr) {
      return res.status(400).json({ error: 'lat and lng are required' });
    }

    const zones = await safetyService.getNearbySafetyZones(
      parseFloat(latStr),
      parseFloat(lngStr),
      radiusStr ? parseFloat(radiusStr) : 5
    );

    res.json({ success: true, data: zones });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
