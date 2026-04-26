import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import { config } from './config';
import { userRoutes } from './routes';
import { avatarRoutes } from './routes/avatarRoutes';
import { tenantRoutes } from './routes/tenantRoutes';
import { errorHandler } from './middleware/errorHandler';
import { logger } from './utils/logger';
import { connectDatabase, disconnectDatabase } from './database/prisma';

const app = express();

// ===========================================
// SECURITY & PARSING MIDDLEWARE
// ===========================================

// Security headers
app.use(helmet());

// CORS configuration
app.use(cors());

// Response compression
app.use(compression());

// Cookie parser (for httpOnly cookie auth)
app.use(cookieParser());

// Request body size limits
// Default JSON body limit is 1MB for regular API requests
// File uploads are handled separately by multer with their own limits
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'user-service',
    timestamp: new Date().toISOString(),
  });
});

// Ready check (includes database)
app.get('/ready', async (req, res) => {
  try {
    // Check database connection
    const { prisma } = await import('./database/prisma');
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      status: 'ready',
      service: 'user-service',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    res.status(503).json({
      status: 'not ready',
      service: 'user-service',
      database: 'disconnected',
      timestamp: new Date().toISOString(),
    });
  }
});

// ===========================================
// API ROUTES
// ===========================================

// User routes - versioned API with backward compatibility
app.use('/api/v1/users', userRoutes);
app.use('/api/users', userRoutes); // Legacy route - kept for backward compatibility

// Avatar routes - mounted under user path with :id parameter
app.use('/api/v1/users/:id/avatar', avatarRoutes);
app.use('/api/users/:id/avatar', avatarRoutes); // Legacy route

// Tenant user management routes
app.use('/api/v1/tenants', tenantRoutes);

// Error handling
app.use(errorHandler);

// Graceful shutdown
const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  await disconnectDatabase();

  process.exit(0);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start server
const startServer = async () => {
  try {
    // Connect to database
    await connectDatabase();

    const PORT = config.port;
    app.listen(PORT, () => {
      logger.info(`User Service running on port ${PORT}`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
};

startServer();

export { app };
