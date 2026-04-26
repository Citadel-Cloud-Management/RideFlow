// Example: How to integrate tracing in ride-service

import { initTracing, tracingMiddleware, startSpan, addSpanAttributes } from '../tracer';
import { Trace } from '../decorators';

// 1. Initialize tracing at service startup (in index.ts)
initTracing({
  serviceName: 'ride-service',
  serviceVersion: process.env.SERVICE_VERSION || '1.0.0',
  environment: process.env.NODE_ENV || 'development',
  jaegerEndpoint: process.env.JAEGER_ENDPOINT,
  enabled: process.env.TRACING_ENABLED === 'true',
});

// 2. Add middleware to Express app
// app.use(tracingMiddleware('ride-service'));

// 3. Use decorators in service classes
interface Location {
  lat: number;
  lng: number;
}

class RideService {
  @Trace('ride.create')
  async createRide(userId: string, pickup: Location, dropoff: Location) {
    addSpanAttributes({
      'ride.user_id': userId,
      'ride.pickup.lat': pickup.lat,
      'ride.pickup.lng': pickup.lng,
    });

    // Your existing logic...
  }

  @Trace('ride.findDriver')
  async findDriver(rideId: string, location: Location) {
    // This will automatically create a child span
    return startSpan('matching.searchNearby', async (span) => {
      span.setAttribute('search.radius_km', 5);
      // Call matching service...
    });
  }
}
