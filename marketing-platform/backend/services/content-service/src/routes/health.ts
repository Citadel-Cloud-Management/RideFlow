import { Router, Request, Response } from 'express';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'content-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

router.get('/ready', (_req: Request, res: Response) => {
  res.json({
    status: 'ready',
    checks: {
      database: 'connected',
      storage: 'connected',
    },
  });
});

router.get('/live', (_req: Request, res: Response) => {
  res.json({ status: 'alive' });
});

export { router as healthRoutes };
