import { Router, Request, Response } from 'express';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'healthy',
    service: 'localization-service',
    timestamp: new Date().toISOString(),
  });
});

router.get('/ready', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ready',
    service: 'localization-service',
    timestamp: new Date().toISOString(),
  });
});

router.get('/live', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'live',
    service: 'localization-service',
    timestamp: new Date().toISOString(),
  });
});

export const healthRoutes = router;
