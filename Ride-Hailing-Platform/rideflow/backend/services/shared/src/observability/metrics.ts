import { metrics, Counter, Histogram, UpDownCounter } from '@opentelemetry/api';

const meter = metrics.getMeter('rideflow-metrics');

// Business metrics
export const businessMetrics = {
  ridesCreated: meter.createCounter('rides.created', {
    description: 'Number of rides created',
  }),

  ridesCompleted: meter.createCounter('rides.completed', {
    description: 'Number of rides completed',
  }),

  ridesCancelled: meter.createCounter('rides.cancelled', {
    description: 'Number of rides cancelled',
  }),

  matchingDuration: meter.createHistogram('matching.duration', {
    description: 'Time to match driver with rider',
    unit: 'ms',
  }),

  paymentAmount: meter.createHistogram('payment.amount', {
    description: 'Payment transaction amounts',
    unit: 'usd',
  }),

  activeDrivers: meter.createUpDownCounter('drivers.active', {
    description: 'Number of currently active drivers',
  }),

  activeRides: meter.createUpDownCounter('rides.active', {
    description: 'Number of currently active rides',
  }),
};

// Performance metrics
export const performanceMetrics = {
  requestDuration: meter.createHistogram('http.request.duration', {
    description: 'HTTP request duration',
    unit: 'ms',
  }),

  dbQueryDuration: meter.createHistogram('db.query.duration', {
    description: 'Database query duration',
    unit: 'ms',
  }),

  cacheHits: meter.createCounter('cache.hits', {
    description: 'Number of cache hits',
  }),

  cacheMisses: meter.createCounter('cache.misses', {
    description: 'Number of cache misses',
  }),

  externalApiCalls: meter.createCounter('external.api.calls', {
    description: 'External API calls',
  }),

  externalApiDuration: meter.createHistogram('external.api.duration', {
    description: 'External API call duration',
    unit: 'ms',
  }),
};

// Error metrics
export const errorMetrics = {
  errors: meter.createCounter('errors.total', {
    description: 'Total number of errors',
  }),

  authFailures: meter.createCounter('auth.failures', {
    description: 'Authentication failures',
  }),

  paymentFailures: meter.createCounter('payment.failures', {
    description: 'Payment processing failures',
  }),

  matchingFailures: meter.createCounter('matching.failures', {
    description: 'Driver matching failures',
  }),
};

// Helper functions for recording metrics
export function recordRideCreated(vehicleType: string): void {
  businessMetrics.ridesCreated.add(1, { vehicle_type: vehicleType });
  businessMetrics.activeRides.add(1);
}

export function recordRideCompleted(vehicleType: string, durationMs: number): void {
  businessMetrics.ridesCompleted.add(1, { vehicle_type: vehicleType });
  businessMetrics.activeRides.add(-1);
}

export function recordMatchingDuration(durationMs: number, success: boolean): void {
  businessMetrics.matchingDuration.record(durationMs, { success: String(success) });
  if (!success) {
    errorMetrics.matchingFailures.add(1);
  }
}

export function recordPayment(amount: number, provider: string, success: boolean): void {
  if (success) {
    businessMetrics.paymentAmount.record(amount, { provider });
  } else {
    errorMetrics.paymentFailures.add(1, { provider });
  }
}

export function recordDriverStatus(online: boolean): void {
  businessMetrics.activeDrivers.add(online ? 1 : -1);
}
