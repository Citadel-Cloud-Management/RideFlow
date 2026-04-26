import { Router, Request, Response, NextFunction } from 'express';
import { notificationService } from '../services/notificationService';
import { logger } from '../config/logger';

const router = Router();

/**
 * Internal service authentication middleware
 * Validates X-Internal-Service-Key header for service-to-service calls
 */
const internalAuthMiddleware = (req: Request, res: Response, next: NextFunction): void => {
  const serviceSecret = process.env.INTERNAL_SERVICE_SECRET;

  if (!serviceSecret) {
    logger.error('INTERNAL_SERVICE_SECRET environment variable not configured');
    res.status(500).json({
      success: false,
      error: 'Service authentication not configured',
    });
    return;
  }

  const serviceKey = req.headers['x-internal-service-key'] as string;

  if (!serviceKey) {
    res.status(401).json({
      success: false,
      error: 'Internal service authentication required',
    });
    return;
  }

  if (serviceKey !== serviceSecret) {
    res.status(403).json({
      success: false,
      error: 'Invalid internal service credentials',
    });
    return;
  }

  next();
};

// Health check (no auth - used by load balancers)
router.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'notification-service' });
});

// Send push notification (internal only)
router.post('/notifications/push', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const success = await notificationService.sendPush(req.body);
    res.json({ success });
  } catch (error) {
    logger.error({ error }, 'Failed to send push');
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

// Send SMS (internal only)
router.post('/notifications/sms', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const success = await notificationService.sendSMS(req.body);
    res.json({ success });
  } catch (error) {
    logger.error({ error }, 'Failed to send SMS');
    res.status(500).json({ error: 'Failed to send SMS' });
  }
});

// Send email (internal only)
router.post('/notifications/email', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const success = await notificationService.sendEmail(req.body);
    res.json({ success });
  } catch (error) {
    logger.error({ error }, 'Failed to send email');
    res.status(500).json({ error: 'Failed to send email' });
  }
});

// Register device token (internal only)
router.post('/notifications/devices', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { userId, token, platform } = req.body;
    await notificationService.registerDeviceToken(userId, token, platform);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to register device');
    res.status(500).json({ error: 'Failed to register device' });
  }
});

// Unregister device token (internal only)
router.delete('/notifications/devices', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const { userId, token } = req.body;
    await notificationService.unregisterDeviceToken(userId, token);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to unregister device');
    res.status(500).json({ error: 'Failed to unregister device' });
  }
});

// Get preferences (internal only)
router.get('/notifications/users/:userId/preferences', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const prefs = await notificationService.getPreferences(req.params.userId);
    res.json(prefs);
  } catch (error) {
    logger.error({ error }, 'Failed to get preferences');
    res.status(500).json({ error: 'Failed to get preferences' });
  }
});

// Update preferences (internal only)
router.put('/notifications/users/:userId/preferences', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    await notificationService.updatePreferences(req.params.userId, req.body);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to update preferences');
    res.status(500).json({ error: 'Failed to update preferences' });
  }
});

// Send bulk notifications (internal only)
router.post('/notifications/bulk', internalAuthMiddleware, async (req: Request, res: Response) => {
  try {
    const result = await notificationService.sendBulk(req.body.notifications);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to send bulk');
    res.status(500).json({ error: 'Failed to send bulk notifications' });
  }
});

export { router as routes };
