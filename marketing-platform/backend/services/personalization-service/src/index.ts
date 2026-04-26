/**
 * Personalization & Experimentation Service
 * User profiling, segmentation, recommendations, experiments, and feature flags
 * NO EXTERNAL INTEGRATIONS - AWS-native only
 */

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { logger } from './utils/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';

// Route imports
import { profileRoutes } from './routes/profiles';
import { segmentRoutes } from './routes/segments';
import { recommendationRoutes } from './routes/recommendations';
import { experimentRoutes } from './routes/experiments';
import { flagRoutes } from './routes/flags';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3007;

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
  max: 2000, // Higher limit for personalization API
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Request logging
app.use(requestLogger);

// Health check (no auth required)
app.use('/health', healthRoutes);

// API Routes - User Profiling
app.use('/api/v1/personalization/profiles', profileRoutes);

// API Routes - Segments
app.use('/api/v1/personalization/segments', segmentRoutes);

// API Routes - Recommendations & Rules
app.use('/api/v1/personalization', recommendationRoutes);

// API Routes - Experimentation
app.use('/api/v1/experiments', experimentRoutes);

// API Routes - Feature Flags
app.use('/api/v1/flags', flagRoutes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Start server
app.listen(PORT, () => {
  logger.info(`Personalization Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET/POST /api/v1/personalization/profiles');
  logger.info('  - GET/POST /api/v1/personalization/segments');
  logger.info('  - POST /api/v1/personalization/segments/evaluate');
  logger.info('  - POST /api/v1/personalization/recommend');
  logger.info('  - POST /api/v1/personalization/next-best-action');
  logger.info('  - POST /api/v1/personalization/content');
  logger.info('  - GET/POST /api/v1/personalization/rules');
  logger.info('  - GET/POST /api/v1/experiments');
  logger.info('  - POST /api/v1/experiments/:id/assign');
  logger.info('  - GET /api/v1/experiments/:id/results');
  logger.info('  - GET/POST /api/v1/flags');
  logger.info('  - POST /api/v1/flags/:key/evaluate');
  logger.info('  - POST /api/v1/flags/bulk-evaluate');
});

export default app;
