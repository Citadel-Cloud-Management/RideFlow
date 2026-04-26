import express from 'express';
import financeRoutes from './routes/financeRoutes';

const app = express();
const PORT = process.env.PORT || 3016;

app.use(express.json());

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'driver-finance-service' });
});

// Finance routes
app.use('/finance', financeRoutes);

app.listen(PORT, () => {
  console.log(`Driver Finance service running on port ${PORT}`);
});

export default app;
