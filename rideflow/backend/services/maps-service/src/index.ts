import express from 'express';
import mapsRoutes from './routes/mapsRoutes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { mapsService } from './services/mapsService';
import { logger } from './config/logger';

const app = express();
const PORT = process.env.PORT || 3018;

app.use(express.json());

// Health check (no auth required)
app.get('/health', async (req, res) => {
  try {
    const health = await mapsService.checkProvidersHealth();
    res.json({
      status: 'healthy',
      service: 'maps-service',
      timestamp: new Date().toISOString(),
      providers: health,
    });
  } catch (error) {
    res.status(503).json({
      status: 'degraded',
      service: 'maps-service',
      timestamp: new Date().toISOString(),
    });
  }
});

// Maps routes
app.use('/maps', mapsRoutes);

// 404 handler
app.use(notFoundHandler);

// Error handler (must be last)
app.use(errorHandler);

app.listen(PORT, () => {
  logger.info({ port: PORT, environment: process.env.NODE_ENV || 'development' }, 'Maps service running');
});

export default app;
