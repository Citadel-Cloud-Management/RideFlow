import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { healthRoutes } from './routes/health';
import { offerRoutes } from './routes/offers';
import { couponRoutes } from './routes/coupons';
import { inappRoutes } from './routes/inapp';
import { trialRoutes } from './routes/trial';
import { requestLogger } from './middleware/requestLogger';
import { errorHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';

const app = express();
const PORT = process.env.PORT || 3010;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-tenant-id'],
}));

// Compression
app.use(compression());

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Limit each IP to 1000 requests per windowMs
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});
app.use(limiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Request logging
app.use(requestLogger);

// Health routes (no auth required)
app.use('/health', healthRoutes);

// Commerce API routes
app.use('/commerce/offers', offerRoutes);
app.use('/commerce/coupons', couponRoutes);
app.use('/commerce/inapp', inappRoutes);
app.use('/commerce/trial', trialRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`Commerce Service started on port ${PORT}`, {
    service: 'commerce-service',
    port: PORT,
    environment: process.env.NODE_ENV || 'development',
  });
});

export default app;
