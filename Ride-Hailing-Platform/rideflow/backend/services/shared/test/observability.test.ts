/**
 * Test file for OpenTelemetry integration
 * This file demonstrates how to test observability features
 */

import { expect } from 'chai';
import { trace, metrics, SpanStatusCode } from '@opentelemetry/api';
import {
  recordRideCreated,
  recordRideCompleted,
  recordMatchingDuration,
  recordPayment,
  recordDriverStatus,
  performanceMetrics,
  errorMetrics,
} from '../src/observability/metrics';

describe('OpenTelemetry Integration', () => {
  describe('Metrics Recording', () => {
    it('should record ride creation', () => {
      // This should not throw
      expect(() => recordRideCreated('sedan')).to.not.throw();
      expect(() => recordRideCreated('suv')).to.not.throw();
    });

    it('should record ride completion', () => {
      const duration = 1800000; // 30 minutes
      expect(() => recordRideCompleted('sedan', duration)).to.not.throw();
    });

    it('should record matching duration with success', () => {
      expect(() => recordMatchingDuration(1500, true)).to.not.throw();
    });

    it('should record matching duration with failure', () => {
      expect(() => recordMatchingDuration(5000, false)).to.not.throw();
    });

    it('should record successful payment', () => {
      expect(() => recordPayment(25.50, 'stripe', true)).to.not.throw();
    });

    it('should record failed payment', () => {
      expect(() => recordPayment(25.50, 'stripe', false)).to.not.throw();
    });

    it('should record driver status changes', () => {
      expect(() => recordDriverStatus(true)).to.not.throw();  // Online
      expect(() => recordDriverStatus(false)).to.not.throw(); // Offline
    });
  });

  describe('Performance Metrics', () => {
    it('should record cache hits', () => {
      expect(() => {
        performanceMetrics.cacheHits.add(1, {
          cache_type: 'redis',
        });
      }).to.not.throw();
    });

    it('should record cache misses', () => {
      expect(() => {
        performanceMetrics.cacheMisses.add(1, {
          cache_type: 'redis',
        });
      }).to.not.throw();
    });

    it('should record database query duration', () => {
      expect(() => {
        performanceMetrics.dbQueryDuration.record(150, {
          query_type: 'select',
          table: 'rides',
        });
      }).to.not.throw();
    });

    it('should record external API calls', () => {
      expect(() => {
        performanceMetrics.externalApiCalls.add(1, {
          api: 'google-maps',
          endpoint: '/directions',
        });
      }).to.not.throw();
    });
  });

  describe('Error Metrics', () => {
    it('should record general errors', () => {
      expect(() => {
        errorMetrics.errors.add(1, {
          error_type: 'server',
          service: 'ride-service',
        });
      }).to.not.throw();
    });

    it('should record authentication failures', () => {
      expect(() => {
        errorMetrics.authFailures.add(1, {
          method: 'jwt',
          reason: 'expired',
        });
      }).to.not.throw();
    });
  });

  describe('Manual Span Creation', () => {
    it('should create and end a span successfully', () => {
      const tracer = trace.getTracer('test-service');

      const span = tracer.startSpan('testOperation', {
        attributes: {
          'test.attribute': 'value',
        },
      });

      expect(span).to.exist;

      span.setAttribute('custom.attribute', 'test');
      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
    });

    it('should record exceptions in spans', () => {
      const tracer = trace.getTracer('test-service');
      const span = tracer.startSpan('errorOperation');

      const error = new Error('Test error');

      expect(() => {
        span.recordException(error);
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        });
        span.end();
      }).to.not.throw();
    });

    it('should create nested spans', () => {
      const tracer = trace.getTracer('test-service');

      const parentSpan = tracer.startSpan('parentOperation');
      const childSpan = tracer.startSpan('childOperation');

      expect(parentSpan).to.exist;
      expect(childSpan).to.exist;

      childSpan.end();
      parentSpan.end();
    });
  });

  describe('Metric Labels', () => {
    it('should accept different label combinations', () => {
      expect(() => {
        performanceMetrics.requestDuration.record(100, {
          method: 'GET',
          route: '/api/rides',
          status_code: '200',
        });
      }).to.not.throw();

      expect(() => {
        performanceMetrics.requestDuration.record(150, {
          method: 'POST',
          route: '/api/rides',
          status_code: '201',
        });
      }).to.not.throw();
    });

    it('should handle metrics without labels', () => {
      const meter = metrics.getMeter('test-meter');
      const counter = meter.createCounter('test.counter');

      expect(() => {
        counter.add(1);
        counter.add(5);
      }).to.not.throw();
    });
  });
});

describe('Observability Best Practices', () => {
  it('should demonstrate proper span lifecycle', () => {
    const tracer = trace.getTracer('test-service');

    async function simulateOperation() {
      const span = tracer.startSpan('simulateOperation');

      try {
        // Simulate work
        span.setAttribute('work.items', 10);

        // Simulate success
        span.setStatus({ code: SpanStatusCode.OK });
        return 'success';
      } catch (error) {
        span.setStatus({
          code: SpanStatusCode.ERROR,
          message: error.message,
        });
        span.recordException(error);
        throw error;
      } finally {
        span.end();
      }
    }

    return expect(simulateOperation()).to.eventually.equal('success');
  });

  it('should demonstrate proper attribute naming', () => {
    const tracer = trace.getTracer('test-service');
    const span = tracer.startSpan('demoAttributes');

    // Good: Semantic naming
    span.setAttribute('http.method', 'POST');
    span.setAttribute('http.status_code', 200);
    span.setAttribute('user.id', 'user123');
    span.setAttribute('ride.id', 'ride456');

    // Good: Low cardinality labels
    span.setAttribute('vehicle.type', 'sedan');
    span.setAttribute('payment.provider', 'stripe');

    span.end();
  });

  it('should demonstrate metric aggregation', () => {
    const meter = metrics.getMeter('test-metrics');

    const requestCounter = meter.createCounter('http.requests');
    const responseTime = meter.createHistogram('http.duration');

    // Simulate multiple requests
    for (let i = 0; i < 10; i++) {
      requestCounter.add(1, {
        method: 'GET',
        status: '200',
      });

      responseTime.record(Math.random() * 1000, {
        method: 'GET',
        route: '/api/test',
      });
    }
  });
});
