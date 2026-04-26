import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { healthRoutes } from './routes/health';
import { leadScoringRoutes } from './routes/leadScoring';
import { churnRoutes } from './routes/churn';
import { generationRoutes } from './routes/generation';
import { requestLogger } from './middleware/requestLogger';
import { errorHandler } from './middleware/errorHandler';
import logger from './utils/logger';

const app = express();
const PORT = process.env.PORT || 3011;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'x-tenant-id'],
}));

// Compression
app.use(compression());

// Rate limiting - more restrictive for AI endpoints due to cost
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // Limit each IP to 500 requests per windowMs
  message: { error: 'Too many requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

const aiLimiter = rateLimit({
  windowMs: 1 * 60 * 1000, // 1 minute
  max: 20, // Limit AI generation endpoints
  message: { error: 'AI generation rate limit exceeded, please try again later' },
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

// AI API routes
app.use('/ai/leads', leadScoringRoutes);
app.use('/ai/churn', churnRoutes);
app.use('/ai/content', aiLimiter, generationRoutes);

// Error handling
app.use(errorHandler);

// 404 handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start server
app.listen(PORT, () => {
  logger.info(`AI Content Service started on port ${PORT}`, {
    service: 'ai-content-service',
    port: PORT,
    environment: process.env.NODE_ENV || 'development',
  });
});

export default app;
