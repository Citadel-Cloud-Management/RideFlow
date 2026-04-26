import express from 'express';
import poolingRoutes from './routes/poolingRoutes';

const app = express();
const PORT = process.env.PORT || 3015;

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'pooling-service' });
});

// Pool routes
app.use('/pool', poolingRoutes);

app.listen(PORT, () => {
  console.log(`Pooling service running on port ${PORT}`);
});

export default app;
