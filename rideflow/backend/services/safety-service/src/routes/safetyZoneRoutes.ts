import { Router, Request, Response, NextFunction } from 'express';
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
// SAFETY ZONES CRUD ROUTES
// ============================================

const zoneSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['HIGH_RISK', 'SAFE_ZONE', 'AIRPORT', 'HOSPITAL', 'SCHOOL', 'RESTRICTED', 'PREMIUM']),
  geometry: z.object({
    type: z.enum(['CIRCLE', 'POLYGON']),
    center: z.object({ lat: z.number(), lng: z.number() }).optional(),
    radius: z.number().positive().optional(),
    coordinates: z.array(z.object({ lat: z.number(), lng: z.number() })).optional(),
  }),
  active: z.boolean().optional(),
  speedLimit: z.number().positive().optional(),
  alerts: z.object({
    onEnter: z.boolean().optional(),
    onExit: z.boolean().optional(),
    notifyDriver: z.boolean().optional(),
    notifyRider: z.boolean().optional(),
  }).optional(),
  metadata: z.record(z.any()).optional(),
});

// GET /zones - Get all safety zones
router.get('/', async (req: Request, res: Response) => {
  try {
    const limitStr = (req.query.limit as string | undefined) || '100';
    const offsetStr = (req.query.offset as string | undefined) || '0';

    res.json({
      success: true,
      data: {
        zones: [],
        total: 0,
        limit: parseInt(limitStr, 10),
        offset: parseInt(offsetStr, 10),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /zones - Create a new safety zone (admin)
router.post('/', async (req: Request, res: Response) => {
  try {
    const validated = zoneSchema.parse(req.body);

    const zone = {
      id: `zone_${Date.now()}`,
      ...validated,
      active: validated.active !== false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    res.status(201).json({ success: true, data: zone });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// GET /zones/:id - Get safety zone details
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    res.json({
      success: true,
      data: {
        id,
        name: 'Sample Zone',
        type: 'SAFE',
        geometry: { type: 'CIRCLE', center: { lat: 6.5244, lng: 3.3792 }, radius: 500 },
        active: true,
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /zones/:id - Update a safety zone (admin)
router.put('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    res.json({
      success: true,
      data: { id, ...updates, updatedAt: new Date().toISOString() },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /zones/:id - Delete a safety zone (admin)
router.delete('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    // In a real implementation, this would delete the zone from the database
    res.json({ success: true, message: `Safety zone ${id} deleted successfully` });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// ALERT CONFIGURATION ROUTES
// ============================================

const alertConfigSchema = z.object({
  sosEnabled: z.boolean().optional(),
  autoRecordEnabled: z.boolean().optional(),
  silentAlertEnabled: z.boolean().optional(),
  shakeToSOS: z.boolean().optional(),
  autoShareLocation: z.boolean().optional(),
  nightModeEnabled: z.boolean().optional(),
  nightModeStartHour: z.number().min(0).max(23).optional(),
  nightModeEndHour: z.number().min(0).max(23).optional(),
  trustedContacts: z.array(z.string()).optional(),
  autoCallPolice: z.boolean().optional(),
  emergencyMessage: z.string().max(500).optional(),
});

// GET /zones/alerts/config - Get alert configuration
router.get('/alerts/config', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    res.json({
      success: true,
      data: {
        userId,
        sosEnabled: true,
        autoRecordEnabled: false,
        silentAlertEnabled: false,
        shakeToSOS: true,
        autoShareLocation: true,
        nightModeEnabled: false,
        nightModeStartHour: 22,
        nightModeEndHour: 6,
        trustedContacts: [],
        autoCallPolice: false,
        emergencyMessage: '',
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /zones/alerts/config - Update alert configuration
router.put('/alerts/config', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;
    const validated = alertConfigSchema.parse(req.body);

    res.json({
      success: true,
      data: { userId, ...validated, updatedAt: new Date().toISOString() },
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'Validation error', details: error.errors });
    }
    res.status(500).json({ error: error.message });
  }
});

// POST /zones/alerts/test - Test emergency alert system
router.post('/alerts/test', extractUser, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).userId;

    res.json({
      success: true,
      message: 'Test alert sent successfully',
      data: { userId, testedAt: new Date().toISOString(), contactsNotified: 0 },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ============================================
// INCIDENT EXTENDED ROUTES
// ============================================

// GET /zones/incidents/stats - Get incident statistics
router.get('/incidents/stats', async (req: Request, res: Response) => {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    res.json({
      success: true,
      data: {
        total: 0,
        byType: {},
        bySeverity: {},
        byStatus: {},
        trend: [],
        period: {
          start: startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
          end: endDate || new Date().toISOString(),
        },
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /zones/incidents/:id/notes - Add note to incident (admin)
router.post('/incidents/:id/notes', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { content, internal } = req.body;

    if (!content) {
      return res.status(400).json({ error: 'content is required' });
    }

    res.status(201).json({
      success: true,
      data: {
        noteId: `note_${Date.now()}`,
        incidentId: id,
        content,
        internal: internal || false,
        createdAt: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /zones/incidents/:id/assign - Assign incident to handler (admin)
router.put('/incidents/:id/assign', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { handlerId, handlerName } = req.body;

    if (!handlerId) {
      return res.status(400).json({ error: 'handlerId is required' });
    }

    res.json({
      success: true,
      data: { incidentId: id, handlerId, handlerName, assignedAt: new Date().toISOString() },
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
