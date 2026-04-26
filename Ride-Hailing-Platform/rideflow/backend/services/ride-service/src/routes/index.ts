import { Router } from 'express';
import { rideRoutes } from './ride.routes';

const router = Router();

// Health check endpoint
router.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'ride-service',
    timestamp: new Date().toISOString(),
  });
});

// Ride routes
router.use('/rides', rideRoutes);

export { router as routes };
