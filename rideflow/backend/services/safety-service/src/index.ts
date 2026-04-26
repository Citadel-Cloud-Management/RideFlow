import express from 'express';
import safetyRoutes from './routes/safetyRoutes';

const app = express();
const PORT = process.env.PORT || 3017;

app.use(express.json());

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'healthy', service: 'safety-service' });
});

// Safety routes
app.use('/safety', safetyRoutes);

app.listen(PORT, () => {
  console.log(`Safety service running on port ${PORT}`);
});

export default app;
