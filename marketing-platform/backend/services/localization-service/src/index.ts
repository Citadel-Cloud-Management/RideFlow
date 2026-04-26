/**
 * Localization & Global Marketing Service
 * Languages, locales, translations, geo-detection, pricing, compliance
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
import { i18nRoutes } from './routes/i18n';
import { geoRoutes } from './routes/geo';
import { pricingRoutes } from './routes/pricing';
import { complianceRoutes } from './routes/compliance';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3009;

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
  max: 2000, // Higher limit for localization API
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Request logging
app.use(requestLogger);

// Health check (no auth required)
app.use('/health', healthRoutes);

// API Routes - i18n (Languages, Locales, Strings)
app.use('/api/v1/i18n', i18nRoutes);

// API Routes - Geo Detection & Content
app.use('/api/v1/geo', geoRoutes);

// API Routes - Localized Pricing & Currency
app.use('/api/v1/pricing', pricingRoutes);

// API Routes - Compliance Messages
app.use('/api/v1/compliance', complianceRoutes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Start server
app.listen(PORT, () => {
  logger.info(`Localization Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET /api/v1/i18n/languages');
  logger.info('  - GET /api/v1/i18n/locales');
  logger.info('  - GET /api/v1/i18n/strings');
  logger.info('  - GET/PUT /api/v1/i18n/strings/:key');
  logger.info('  - POST /api/v1/i18n/translate-request');
  logger.info('  - GET /api/v1/geo/detect');
  logger.info('  - GET/POST /api/v1/geo/content');
  logger.info('  - GET /api/v1/geo/countries');
  logger.info('  - GET /api/v1/pricing/localized');
  logger.info('  - GET /api/v1/pricing/currency');
  logger.info('  - GET /api/v1/pricing/currencies');
  logger.info('  - GET /api/v1/compliance/messages');
  logger.info('  - GET /api/v1/compliance/requirements');
  logger.info('  - POST /api/v1/compliance/check');
});

export default app;
