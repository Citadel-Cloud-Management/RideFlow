/**
 * SEO & Search Visibility Service
 * Foundation for organic self-advertising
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
import { keywordRoutes } from './routes/keywords';
import { sitemapRoutes } from './routes/sitemap';
import { metaTagRoutes } from './routes/metaTags';
import { crawlRoutes } from './routes/crawl';
import { analyticsRoutes } from './routes/analytics';
import { schemaRoutes } from './routes/schema';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3001;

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

// API Routes - SEO & Search Visibility
app.use('/api/v1/seo/keywords', keywordRoutes);
app.use('/api/v1/seo/sitemap', sitemapRoutes);
app.use('/api/v1/seo/meta-tags', metaTagRoutes);
app.use('/api/v1/seo/crawl', crawlRoutes);
app.use('/api/v1/seo/analytics', analyticsRoutes);
app.use('/api/v1/seo/schema', schemaRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`SEO Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET/POST /api/v1/seo/keywords');
  logger.info('  - GET/POST /api/v1/seo/sitemap');
  logger.info('  - GET/POST /api/v1/seo/meta-tags');
  logger.info('  - POST /api/v1/seo/crawl');
  logger.info('  - GET /api/v1/seo/analytics');
  logger.info('  - GET/POST /api/v1/seo/schema');
});

export default app;
