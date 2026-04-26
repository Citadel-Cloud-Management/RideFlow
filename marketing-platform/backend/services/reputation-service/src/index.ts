/**
 * Reputation, Trust & Brand Service
 * Reviews, ratings, testimonials, NPS, CSAT, badges, and brand mentions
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
import { reviewRoutes } from './routes/reviews';
import { ratingRoutes } from './routes/ratings';
import { testimonialRoutes } from './routes/testimonials';
import { surveyRoutes } from './routes/surveys';
import { badgeRoutes } from './routes/badges';
import { mentionRoutes } from './routes/mentions';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env['PORT'] || 3008;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env['ALLOWED_ORIGINS']?.split(',') || ['http://localhost:3000'],
  credentials: true,
}));

// Performance middleware
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000,
  message: { error: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Request logging
app.use(requestLogger);

// Health check (no auth required)
app.use('/health', healthRoutes);

// API Routes - Reviews
app.use('/api/v1/reputation/reviews', reviewRoutes);

// API Routes - Ratings (aggregated)
app.use('/api/v1/reputation/ratings', ratingRoutes);

// API Routes - Testimonials
app.use('/api/v1/reputation/testimonials', testimonialRoutes);

// API Routes - Surveys (NPS & CSAT)
app.use('/api/v1/reputation', surveyRoutes);

// API Routes - Trust Badges
app.use('/api/v1/reputation/badges', badgeRoutes);

// API Routes - Brand Mentions
app.use('/api/v1/reputation/mentions', mentionRoutes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Start server
app.listen(PORT, () => {
  logger.info(`Reputation Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET/POST /api/v1/reputation/reviews');
  logger.info('  - GET /api/v1/reputation/ratings');
  logger.info('  - GET /api/v1/reputation/ratings/trends');
  logger.info('  - GET/POST /api/v1/reputation/testimonials');
  logger.info('  - POST /api/v1/reputation/testimonials/:id/approve');
  logger.info('  - POST /api/v1/reputation/nps');
  logger.info('  - GET /api/v1/reputation/nps/results');
  logger.info('  - POST /api/v1/reputation/csat');
  logger.info('  - GET /api/v1/reputation/csat/results');
  logger.info('  - GET/POST /api/v1/reputation/badges');
  logger.info('  - GET /api/v1/reputation/mentions');
  logger.info('  - GET /api/v1/reputation/mentions/analytics/summary');
});

export default app;
