/**
 * ===========================================
 * Health Check Implementation Example
 * ===========================================
 * Example implementation for integrating health checks
 * into a RideFlow microservice
 */

import express from 'express';
import { PrismaClient } from '@prisma/client';
import { createClient } from 'redis';
import {
  HealthChecker,
  createHealthCheckFunctions,
  registerHealthRoutes,
} from './index';

// Example service setup
const app = express();
const prisma = new PrismaClient();
const redisClient = createClient({ url: process.env.REDIS_URL });

// Initialize Redis connection
redisClient.connect().catch(console.error);

// Create health checker with all available checks
const healthChecker = new HealthChecker({
  serviceName: 'example-service', // Change to your service name
  version: process.env.npm_package_version || '1.0.0',
  checks: {
    // Database check (Prisma/PostgreSQL)
    database: createHealthCheckFunctions.database(prisma),

    // Redis check
    redis: createHealthCheckFunctions.redis(redisClient),

    // Custom checks
    custom: {
      // Memory usage check (warn at 90%)
      memory: createHealthCheckFunctions.memory(90),

      // External service check (if applicable)
      // externalApi: createHealthCheckFunctions.httpService(
      //   'https://api.example.com/health',
      //   'External API'
      // ),

      // Custom business logic check
      customCheck: async () => {
        try {
          // Your custom health check logic here
          // For example, check if a critical file exists, verify configuration, etc.

          return {
            status: 'pass',
            message: 'Custom check passed',
          };
        } catch (error) {
          return {
            status: 'fail',
            message: 'Custom check failed',
            details: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      },
    },
  },
});

// Register health check routes
// This adds: /health, /health/live, /health/ready, /health/startup
registerHealthRoutes(app, healthChecker);

// Alternative: Manual route registration with custom paths
// import { createHealthEndpoints } from './express';
// const healthEndpoints = createHealthEndpoints(healthChecker);
// app.get('/custom-health', healthEndpoints.health);
// app.get('/alive', healthEndpoints.liveness);
// app.get('/ready', healthEndpoints.readiness);

// Your other routes and middleware
app.get('/api/example', (req, res) => {
  res.json({ message: 'Example endpoint' });
});

// Graceful shutdown - disconnect all resources
const gracefulShutdown = async (signal: string) => {
  console.log(`Received ${signal}. Starting graceful shutdown...`);

  try {
    // Close database connection
    await prisma.$disconnect();

    // Close Redis connection
    await redisClient.quit();

    // Close other connections as needed

    console.log('Graceful shutdown completed');
    process.exit(0);
  } catch (error) {
    console.error('Error during graceful shutdown:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// Start server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Example service running on port ${PORT}`);
  console.log(`Health check available at http://localhost:${PORT}/health`);
});

export { app, healthChecker };
