/**
 * Email Marketing Service
 * Comprehensive email campaign management and automation
 * NO EXTERNAL INTEGRATIONS - AWS-native only (SES, SQS)
 */

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import { logger } from './utils/logger';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';

// Route imports
import campaignRoutes from './routes/campaigns';
import listRoutes from './routes/lists';
import sendRoutes from './routes/send';
import templateRoutes from './routes/templates';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3004;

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

// Note: Rate limiting can be added by installing express-rate-limit if needed

// Request logging
app.use(requestLogger);

// Health check (no auth required)
app.use('/health', healthRoutes);

// API Routes - Email Marketing
app.use('/api/v1/email/campaigns', campaignRoutes);
app.use('/api/v1/email/lists', listRoutes);
app.use('/api/v1/email/send', sendRoutes);
app.use('/api/v1/email/templates', templateRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`Email Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET/POST /api/v1/email/campaigns');
  logger.info('  - GET/POST /api/v1/email/lists');
  logger.info('  - POST /api/v1/email/send');
  logger.info('  - GET/POST /api/v1/email/templates');
});

export default app;
