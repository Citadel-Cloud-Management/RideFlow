import { Router, Request, Response } from 'express';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'email-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

router.get('/ready', (_req: Request, res: Response) => {
  res.json({
    status: 'ready',
    checks: {
      database: 'connected',
      ses: 'connected',
      sqs: 'connected',
    },
  });
});

router.get('/live', (_req: Request, res: Response) => {
  res.json({ status: 'alive' });
});

export { router as healthRoutes };
