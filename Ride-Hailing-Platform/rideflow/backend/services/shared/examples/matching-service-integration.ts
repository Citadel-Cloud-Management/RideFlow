/**
 * Example: Integrating OpenTelemetry with Matching Service
 *
 * This example demonstrates custom span creation and metrics
 * for the driver matching service.
 */

import express from 'express';
import { trace, SpanStatusCode } from '@opentelemetry/api';
import {
  setupObservability,
  recordMatchingDuration,
  performanceMetrics,
} from '@rideflow/shared/observability';

const app = express();
const tracer = trace.getTracer('matching-service');

// Initialize observability
setupObservability(app, {
  serviceName: 'matching-service',
  serviceVersion: '1.0.0',
});

app.use(express.json());

app.post('/match', async (req, res) => {
  const startTime = Date.now();

  // Create a span for the entire matching operation
  const matchSpan = tracer.startSpan('matchDriver', {
    attributes: {
      'ride.pickup_lat': req.body.pickup.lat,
      'ride.pickup_lng': req.body.pickup.lng,
      'ride.vehicle_type': req.body.vehicleType,
    },
  });

  try {
    // Step 1: Find available drivers
    const findSpan = tracer.startSpan('findAvailableDrivers', {
      attributes: { parent: matchSpan.spanContext() },
    });

    const availableDrivers = await findDriversNearby(req.body.pickup, 5000);
    findSpan.setAttribute('drivers.found', availableDrivers.length);
    findSpan.end();

    if (availableDrivers.length === 0) {
      matchSpan.setStatus({
        code: SpanStatusCode.ERROR,
        message: 'No drivers available',
      });
      recordMatchingDuration(Date.now() - startTime, false);
      return res.status(404).json({ error: 'No drivers available' });
    }

    // Step 2: Score and rank drivers
    const scoreSpan = tracer.startSpan('scoreDrivers');
    const scoredDrivers = await scoreDrivers(availableDrivers, req.body);
    scoreSpan.setAttribute('drivers.scored', scoredDrivers.length);
    scoreSpan.end();

    // Step 3: Select best driver
    const selectSpan = tracer.startSpan('selectDriver');
    const selectedDriver = scoredDrivers[0];
    selectSpan.setAttribute('driver.id', selectedDriver.id);
    selectSpan.setAttribute('driver.score', selectedDriver.score);
    selectSpan.end();

    // Step 4: Send notification
    const notifySpan = tracer.startSpan('notifyDriver');
    await notifyDriver(selectedDriver.id, req.body);
    notifySpan.end();

    // Record success
    const duration = Date.now() - startTime;
    recordMatchingDuration(duration, true);
    matchSpan.setStatus({ code: SpanStatusCode.OK });
    matchSpan.setAttribute('matching.duration_ms', duration);
    matchSpan.setAttribute('driver.id', selectedDriver.id);

    res.json({
      success: true,
      driver: selectedDriver,
      matchingDuration: duration,
    });
  } catch (error) {
    matchSpan.setStatus({
      code: SpanStatusCode.ERROR,
      message: error.message,
    });
    matchSpan.recordException(error);
    recordMatchingDuration(Date.now() - startTime, false);

    res.status(500).json({ error: error.message });
  } finally {
    matchSpan.end();
  }
});

// Cache example with metrics
async function findDriversNearby(location: any, radius: number) {
  const cacheKey = `drivers:${location.lat}:${location.lng}:${radius}`;

  // Check cache
  const cached = await checkCache(cacheKey);
  if (cached) {
    performanceMetrics.cacheHits.add(1, {
      cache_type: 'redis',
      key_prefix: 'drivers',
    });
    return cached;
  }

  performanceMetrics.cacheMisses.add(1, {
    cache_type: 'redis',
    key_prefix: 'drivers',
  });

  // Query database
  const dbStart = Date.now();
  const drivers = await queryDriversFromDB(location, radius);
  performanceMetrics.dbQueryDuration.record(Date.now() - dbStart, {
    query_type: 'geospatial',
    table: 'drivers',
  });

  // Store in cache
  await setCache(cacheKey, drivers, 30);

  return drivers;
}

app.listen(3001, () => {
  console.log('Matching service listening on port 3001');
});

// Placeholder functions
async function checkCache(key: string): Promise<any> {
  return null;
}

async function setCache(key: string, value: any, ttl: number): Promise<void> {
  // Implementation
}

async function queryDriversFromDB(location: any, radius: number): Promise<any[]> {
  return [
    { id: '1', location, available: true },
    { id: '2', location, available: true },
  ];
}

async function scoreDrivers(drivers: any[], ride: any): Promise<any[]> {
  return drivers.map(d => ({ ...d, score: Math.random() * 100 }));
}

async function notifyDriver(driverId: string, ride: any): Promise<void> {
  // Implementation
}
