/**
 * Analytics & Reporting Service
 * Comprehensive marketing analytics and business intelligence
 * NO EXTERNAL INTEGRATIONS - AWS-native only
 */

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { logger } from './utils/logger';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';

// Route imports
import attributionRoutes from './routes/attribution';
import dashboardRoutes from './routes/dashboards';
import eventRoutes from './routes/events';
import reportRoutes from './routes/reports';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3006;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true,
}));

// Performance middleware
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Limit each IP to 1000 requests per windowMs
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Request logging
app.use(requestLogger);

// Health check (no auth required)
app.use('/health', healthRoutes);

// API Routes - Analytics & Reporting
app.use('/api/v1/analytics/attribution', attributionRoutes);
app.use('/api/v1/analytics/dashboards', dashboardRoutes);
app.use('/api/v1/analytics/events', eventRoutes);
app.use('/api/v1/analytics/reports', reportRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`Analytics Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET/POST /api/v1/analytics/attribution');
  logger.info('  - GET/POST /api/v1/analytics/dashboards');
  logger.info('  - GET/POST /api/v1/analytics/events');
  logger.info('  - GET/POST /api/v1/analytics/reports');
});

export default app;
