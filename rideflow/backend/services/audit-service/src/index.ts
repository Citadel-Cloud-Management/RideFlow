import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import { config } from './config';
import { logger } from './config/logger';
import { auditRoutes } from './routes';
import { auditService } from './services/auditService';
import { retentionEnforcementService } from './services/retentionEnforcementService';

const app = express();

// Middleware
app.use(helmet());
app.use(cors({ origin: config.corsOrigins, credentials: true }));
app.use(express.json({ limit: '10mb' })); // Larger limit for batch operations
app.use(pinoHttp({ logger }));

// Health check with immutability verification (COMP-001)
app.get('/health', async (req, res) => {
  const immutabilityStatus = await retentionEnforcementService.verifyImmutabilityTriggers();

  res.json({
    status: 'healthy',
    service: 'audit-service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    immutability: {
      enforced: immutabilityStatus.triggersActive,
      updateTrigger: immutabilityStatus.updateTrigger,
      deleteTrigger: immutabilityStatus.deleteTrigger,
    },
  });
});

// Readiness probe
app.get('/ready', async (req, res) => {
  try {
    // Simple check - could add DB connectivity check
    res.json({ status: 'ready' });
  } catch (error) {
    res.status(503).json({ status: 'not ready' });
  }
});

// Liveness probe
app.get('/live', (req, res) => {
  res.json({ status: 'live' });
});

// API routes
app.use('/api/v1/audit', auditRoutes);

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error({ error: err.message, stack: err.stack, path: req.path }, 'Unhandled error');

  res.status(500).json({
    success: false,
    error: config.isProduction ? 'Internal server error' : err.message,
  });
});

// Start server
const server = app.listen(config.port, () => {
  logger.info(`Audit Service running on port ${config.port}`);
  logger.info(`Environment: ${config.nodeEnv}`);
});

// Start retention enforcement scheduler (COMP-001)
// This uses cron for more reliable scheduling than setTimeout
if (config.isProduction || process.env.ENABLE_RETENTION_ENFORCEMENT === 'true') {
  retentionEnforcementService.startScheduledEnforcement(config.retention.enforcementSchedule);
  logger.info(
    { schedule: config.retention.enforcementSchedule },
    'Retention enforcement scheduler started'
  );
} else {
  logger.info('Retention enforcement scheduler disabled in development mode');
}

// Verify immutability triggers on startup (COMP-001)
(async () => {
  try {
    const immutabilityStatus = await retentionEnforcementService.verifyImmutabilityTriggers();
    if (!immutabilityStatus.triggersActive) {
      logger.warn(
        {
          updateTrigger: immutabilityStatus.updateTrigger,
          deleteTrigger: immutabilityStatus.deleteTrigger,
        },
        'COMP-001 WARNING: Audit log immutability triggers are not properly configured!'
      );
    } else {
      logger.info('COMP-001: Audit log immutability triggers verified');
    }
  } catch (error: any) {
    logger.error({ error: error.message }, 'Failed to verify immutability triggers');
  }
})();

// Graceful shutdown
const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}, starting graceful shutdown...`);

  // Stop retention enforcement scheduler
  retentionEnforcementService.stopScheduledEnforcement();
  logger.info('Retention enforcement scheduler stopped');

  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });

  // Force exit after 30 seconds
  setTimeout(() => {
    logger.warn('Forced shutdown after timeout');
    process.exit(1);
  }, 30000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default app;
