import express from 'express';
import mapsRoutes from './routes/mapsRoutes';

const app = express();
const PORT = process.env.PORT || 3018;

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'maps-service' });
});

// Maps routes
app.use('/maps', mapsRoutes);

app.listen(PORT, () => {
  console.log(`Maps service running on port ${PORT}`);
});

export default app;
