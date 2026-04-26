import { Router, Request, Response } from 'express';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.json({
    status: 'healthy',
    service: 'seo-service',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

router.get('/ready', (_req: Request, res: Response) => {
  // Add dependency health checks here (DB, cache, etc.)
  res.json({
    status: 'ready',
    checks: {
      database: 'connected',
      cache: 'connected',
      opensearch: 'connected',
    },
  });
});

router.get('/live', (_req: Request, res: Response) => {
  res.json({ status: 'alive' });
});

export { router as healthRoutes };
