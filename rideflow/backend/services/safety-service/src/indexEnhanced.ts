import express from 'express';
import safetyRoutes from './routes/safetyRoutes';
import safetyRoutesEnhanced from './routes/safetyRoutesEnhanced';
import { initializeKafkaTopics, kafkaProducer } from './config/kafka';
import { generalRateLimit } from './middleware/rateLimit';

const app = express();
const PORT = process.env.PORT || 3017;

app.use(express.json());

// Apply general rate limiting to all routes
app.use(generalRateLimit);

// Health check
app.get('/health', (_req, res) => {
  res.json({
    status: 'healthy',
    service: 'safety-service',
    version: '2.0.0',
    features: [
      'Enhanced SOS with real-time tracking',
      'Emergency responder integration',
      'Trip sharing with ETA updates',
      'Safety scoring',
      'Incident reporting with Kafka',
      'Rate limiting and authentication'
    ]
  });
});

// Safety routes (legacy v1)
app.use('/safety', safetyRoutes);

// Enhanced safety routes (v2)
app.use('/api/v2/safety', safetyRoutesEnhanced);

// Error handling middleware
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Error:', err);
  res.status(err.status || 500).json({
    success: false,
    error: err.message || 'Internal server error',
  });
});

// Initialize Kafka on startup
async function startServer() {
  try {
    // Initialize Kafka topics
    console.log('Initializing Kafka topics...');
    await initializeKafkaTopics();

    // Connect Kafka producer
    console.log('Connecting Kafka producer...');
    await kafkaProducer.connect();

    console.log('Kafka initialized successfully');
  } catch (error) {
    console.error('Failed to initialize Kafka:', error);
    console.log('Service will continue without Kafka');
  }

  app.listen(PORT, () => {
    console.log('========================================');
    console.log(`Safety Service v2.0.0`);
    console.log(`========================================`);
    console.log(`Server running on port ${PORT}`);
    console.log(`Legacy API: http://localhost:${PORT}/safety`);
    console.log(`Enhanced API: http://localhost:${PORT}/api/v2/safety`);
    console.log(`Health: http://localhost:${PORT}/health`);
    console.log('========================================');
  });
}

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM received, shutting down gracefully...');
  await kafkaProducer.disconnect();
  process.exit(0);
});

process.on('SIGINT', async () => {
  console.log('SIGINT received, shutting down gracefully...');
  await kafkaProducer.disconnect();
  process.exit(0);
});

startServer();

export default app;
