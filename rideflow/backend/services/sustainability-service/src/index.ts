import express from 'express';
import sustainabilityRoutes from './routes/sustainabilityRoutes';
import { logger } from './config/logger';

const app = express();
const PORT = process.env.PORT || 3019;

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'sustainability-service' });
});

// Sustainability routes
app.use('/sustainability', sustainabilityRoutes);

app.listen(PORT, () => {
  logger.info(`Sustainability service running on port ${PORT}`);
});

export default app;
