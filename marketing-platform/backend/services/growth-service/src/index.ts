/**
 * Growth & Viral Marketing Service
 * Referral programs, viral loops, and growth hacking automation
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
import referralRoutes from './routes/referrals';
import viralRoutes from './routes/viral';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3003;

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

// API Routes - Growth & Viral Marketing
app.use('/api/v1/growth/referrals', referralRoutes);
app.use('/api/v1/growth/viral', viralRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`Growth Service running on port ${PORT}`);
  logger.info('Endpoints available:');
  logger.info('  - GET/POST /api/v1/growth/referrals');
  logger.info('  - GET/POST /api/v1/growth/viral');
});

export default app;
