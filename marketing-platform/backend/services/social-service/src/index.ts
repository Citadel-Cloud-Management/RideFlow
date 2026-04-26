/**
 * Social Media Marketing Service
 * Social media management, scheduling, and analytics
 * NO EXTERNAL INTEGRATIONS - AWS-native only
 */

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { logger } from './utils/logger';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';

// Route imports
import analyticsRoutes from './routes/analytics';
import hashtagRoutes from './routes/hashtags';
import mentionRoutes from './routes/mentions';
import postRoutes from './routes/posts';
import schedulerRoutes from './routes/scheduler';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3005;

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

// Request logging
app.use(requestLogger);

// Health check (no auth required)
app.use('/health', healthRoutes);

// API Routes - Social Media Marketing
app.use('/api/v1/social/analytics', analyticsRoutes);
app.use('/api/v1/social/hashtags', hashtagRoutes);
app.use('/api/v1/social/mentions', mentionRoutes);
app.use('/api/v1/social/posts', postRoutes);
app.use('/api/v1/social/scheduler', schedulerRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`Social Media Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET /api/v1/social/analytics');
  logger.info('  - GET/POST /api/v1/social/hashtags');
  logger.info('  - GET /api/v1/social/mentions');
  logger.info('  - GET/POST /api/v1/social/posts');
  logger.info('  - GET/POST /api/v1/social/scheduler');
});

export default app;
