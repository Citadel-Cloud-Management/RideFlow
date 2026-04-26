/**
 * Content Marketing Service
 * APIs for content creation, scheduling, and optimization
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
import { articlesRoutes } from './routes/articles';
import { calendarRoutes } from './routes/calendar';
import { optimizationRoutes } from './routes/optimization';
import { mediaRoutes } from './routes/media';
import { templatesRoutes } from './routes/templates';
import { healthRoutes } from './routes/health';

const app = express();
const PORT = process.env.PORT || 3002;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true,
}));

// Performance middleware
app.use(compression());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Rate limiting
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  message: { error: 'Too many requests' },
}));

// Request logging
app.use(requestLogger);

// Health check
app.use('/health', healthRoutes);

// API Routes
app.use('/api/v1/content/articles', articlesRoutes);
app.use('/api/v1/content/calendar', calendarRoutes);
app.use('/api/v1/content/optimization', optimizationRoutes);
app.use('/api/v1/content/media', mediaRoutes);
app.use('/api/v1/content/templates', templatesRoutes);

// Error handling
app.use(errorHandler);

app.listen(PORT, () => {
  logger.info(`Content Service running on port ${PORT}`);
});

export default app;
