/**
 * Example: Integrating OpenTelemetry with Ride Service
 *
 * This example shows how to integrate the observability module
 * into the Ride Service.
 */

import express from 'express';
import { setupObservability, recordRideCreated, recordRideCompleted } from '@rideflow/shared/observability';

const app = express();

// IMPORTANT: Initialize observability FIRST, before any routes or middleware
setupObservability(app, {
  serviceName: 'ride-service',
  serviceVersion: '1.0.0',
});

// Express middleware
app.use(express.json());

// Example route with custom metrics
app.post('/rides', async (req, res) => {
  try {
    const { vehicleType, pickup, destination } = req.body;

    // Create ride in database
    const ride = await createRide({ vehicleType, pickup, destination });

    // Record metric
    recordRideCreated(vehicleType);

    res.status(201).json({ success: true, ride });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.patch('/rides/:id/complete', async (req, res) => {
  try {
    const { id } = req.params;

    // Complete ride
    const ride = await completeRide(id);
    const duration = new Date(ride.completedAt).getTime() - new Date(ride.createdAt).getTime();

    // Record metric
    recordRideCompleted(ride.vehicleType, duration);

    res.json({ success: true, ride });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

app.listen(3000, () => {
  console.log('Ride service listening on port 3000');
});

// Placeholder functions
async function createRide(data: any) {
  // Implementation
  return { id: '123', ...data };
}

async function completeRide(id: string) {
  // Implementation
  return {
    id,
    vehicleType: 'sedan',
    createdAt: new Date(),
    completedAt: new Date()
  };
}
