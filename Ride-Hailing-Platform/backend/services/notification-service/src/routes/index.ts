import { Router, Request, Response } from 'express';
import { notificationService } from '../services/notificationService';
import { logger } from '../config/logger';

const router = Router();

router.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'notification-service' });
});

// Send push notification
router.post('/notifications/push', async (req: Request, res: Response) => {
  try {
    const success = await notificationService.sendPush(req.body);
    res.json({ success });
  } catch (error) {
    logger.error({ error }, 'Failed to send push');
    res.status(500).json({ error: 'Failed to send notification' });
  }
});

// Send SMS
router.post('/notifications/sms', async (req: Request, res: Response) => {
  try {
    const success = await notificationService.sendSMS(req.body);
    res.json({ success });
  } catch (error) {
    logger.error({ error }, 'Failed to send SMS');
    res.status(500).json({ error: 'Failed to send SMS' });
  }
});

// Send email
router.post('/notifications/email', async (req: Request, res: Response) => {
  try {
    const success = await notificationService.sendEmail(req.body);
    res.json({ success });
  } catch (error) {
    logger.error({ error }, 'Failed to send email');
    res.status(500).json({ error: 'Failed to send email' });
  }
});

// Register device token
router.post('/notifications/devices', async (req: Request, res: Response) => {
  try {
    const { userId, token, platform } = req.body;
    await notificationService.registerDeviceToken(userId, token, platform);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to register device');
    res.status(500).json({ error: 'Failed to register device' });
  }
});

// Unregister device token
router.delete('/notifications/devices', async (req: Request, res: Response) => {
  try {
    const { userId, token } = req.body;
    await notificationService.unregisterDeviceToken(userId, token);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to unregister device');
    res.status(500).json({ error: 'Failed to unregister device' });
  }
});

// Get preferences
router.get('/notifications/users/:userId/preferences', async (req: Request, res: Response) => {
  try {
    const prefs = await notificationService.getPreferences(req.params.userId);
    res.json(prefs);
  } catch (error) {
    logger.error({ error }, 'Failed to get preferences');
    res.status(500).json({ error: 'Failed to get preferences' });
  }
});

// Update preferences
router.put('/notifications/users/:userId/preferences', async (req: Request, res: Response) => {
  try {
    await notificationService.updatePreferences(req.params.userId, req.body);
    res.json({ success: true });
  } catch (error) {
    logger.error({ error }, 'Failed to update preferences');
    res.status(500).json({ error: 'Failed to update preferences' });
  }
});

// Send bulk notifications
router.post('/notifications/bulk', async (req: Request, res: Response) => {
  try {
    const result = await notificationService.sendBulk(req.body.notifications);
    res.json(result);
  } catch (error) {
    logger.error({ error }, 'Failed to send bulk');
    res.status(500).json({ error: 'Failed to send bulk notifications' });
  }
});

export { router as routes };
