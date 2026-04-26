/**
 * APM Integration Configuration
 * Integration with Application Performance Monitoring tools
 */

import { logger } from '../observability/logger';

/**
 * APM Provider types
 */
export type APMProvider = 'datadog' | 'newrelic' | 'elastic' | 'dynatrace' | 'custom';

/**
 * APM Configuration
 */
export interface APMConfig {
  provider: APMProvider;
  enabled: boolean;
  serviceName: string;
  environment: string;
  apiKey?: string;
  endpoint?: string;
  sampleRate?: number;
  logLevel?: 'debug' | 'info' | 'warn' | 'error';
}

/**
 * APM Integration Manager
 */
export class APMIntegration {
  private config: APMConfig;
  private client: any = null;

  constructor(config: APMConfig) {
    this.config = config;
    this.initialize();
  }

  /**
   * Initialize APM provider
   */
  private initialize(): void {
    if (!this.config.enabled) {
      logger.info('APM integration disabled');
      return;
    }

    try {
      switch (this.config.provider) {
        case 'datadog':
          this.initializeDatadog();
          break;
        case 'newrelic':
          this.initializeNewRelic();
          break;
        case 'elastic':
          this.initializeElastic();
          break;
        case 'dynatrace':
          this.initializeDynatrace();
          break;
        default:
          logger.warn('Unknown APM provider', { provider: this.config.provider });
      }

      logger.info('APM integration initialized', {
        provider: this.config.provider,
        serviceName: this.config.serviceName,
      });
    } catch (error) {
      logger.error('Failed to initialize APM', { error, provider: this.config.provider });
    }
  }

  /**
   * Initialize Datadog APM
   */
  private initializeDatadog(): void {
    // Datadog APM configuration
    const ddTrace = require('dd-trace');

    this.client = ddTrace.init({
      service: this.config.serviceName,
      env: this.config.environment,
      version: process.env.APP_VERSION || '1.0.0',
      logInjection: true,
      analytics: true,
      runtimeMetrics: true,
      profiling: true,
      sampleRate: this.config.sampleRate || 1.0,
      plugins: true,
    });

    logger.info('Datadog APM initialized');
  }

  /**
   * Initialize New Relic APM
   */
  private initializeNewRelic(): void {
    // New Relic configuration
    const newrelic = require('newrelic');
    this.client = newrelic;

    logger.info('New Relic APM initialized');
  }

  /**
   * Initialize Elastic APM
   */
  private initializeElastic(): void {
    const apm = require('elastic-apm-node');

    this.client = apm.start({
      serviceName: this.config.serviceName,
      serverUrl: this.config.endpoint || process.env.ELASTIC_APM_SERVER_URL,
      secretToken: this.config.apiKey || process.env.ELASTIC_APM_SECRET_TOKEN,
      environment: this.config.environment,
      logLevel: this.config.logLevel || 'info',
      captureBody: 'all',
      captureHeaders: true,
      metricsInterval: '30s',
      transactionSampleRate: this.config.sampleRate || 1.0,
    });

    logger.info('Elastic APM initialized');
  }

  /**
   * Initialize Dynatrace APM
   */
  private initializeDynatrace(): void {
    const dynatrace = require('@dynatrace/oneagent-sdk');

    this.client = dynatrace.createInstance();
    this.client.setLoggingLevel(dynatrace.LoggingLevel.INFO);

    logger.info('Dynatrace APM initialized');
  }

  /**
   * Start a transaction/span
   */
  startTransaction(name: string, type: string, metadata?: Record<string, any>): any {
    if (!this.client) return null;

    try {
      switch (this.config.provider) {
        case 'datadog':
          return this.client.trace(name, { service: this.config.serviceName, type }, () => {
            if (metadata) {
              const span = this.client.scope().active();
              Object.entries(metadata).forEach(([key, value]) => {
                span?.setTag(key, value);
              });
            }
          });

        case 'elastic':
          return this.client.startTransaction(name, type);

        default:
          return null;
      }
    } catch (error) {
      logger.error('Failed to start transaction', { error, name });
      return null;
    }
  }

  /**
   * End a transaction
   */
  endTransaction(transaction: any, success = true): void {
    if (!transaction) return;

    try {
      switch (this.config.provider) {
        case 'elastic':
          transaction.result = success ? 'success' : 'error';
          transaction.end();
          break;

        default:
          break;
      }
    } catch (error) {
      logger.error('Failed to end transaction', { error });
    }
  }

  /**
   * Record custom metric
   */
  recordMetric(name: string, value: number, tags?: Record<string, string>): void {
    if (!this.client) return;

    try {
      switch (this.config.provider) {
        case 'datadog':
          this.client.dogstatsd?.gauge(name, value, tags);
          break;

        case 'newrelic':
          this.client.recordMetric(name, value);
          break;

        default:
          break;
      }
    } catch (error) {
      logger.error('Failed to record metric', { error, name, value });
    }
  }

  /**
   * Record error
   */
  recordError(error: Error, metadata?: Record<string, any>): void {
    if (!this.client) return;

    try {
      switch (this.config.provider) {
        case 'datadog':
          const span = this.client.scope().active();
          if (span) {
            span.setTag('error', true);
            span.setTag('error.message', error.message);
            span.setTag('error.stack', error.stack);
          }
          break;

        case 'elastic':
          this.client.captureError(error, { custom: metadata });
          break;

        case 'newrelic':
          this.client.noticeError(error, metadata);
          break;

        default:
          break;
      }
    } catch (err) {
      logger.error('Failed to record error', { error: err });
    }
  }

  /**
   * Add custom attributes to current transaction
   */
  addCustomAttributes(attributes: Record<string, any>): void {
    if (!this.client) return;

    try {
      switch (this.config.provider) {
        case 'datadog':
          const span = this.client.scope().active();
          if (span) {
            Object.entries(attributes).forEach(([key, value]) => {
              span.setTag(key, value);
            });
          }
          break;

        case 'elastic':
          const transaction = this.client.currentTransaction;
          if (transaction) {
            transaction.setCustomContext(attributes);
          }
          break;

        case 'newrelic':
          this.client.addCustomAttributes(attributes);
          break;

        default:
          break;
      }
    } catch (error) {
      logger.error('Failed to add custom attributes', { error });
    }
  }

  /**
   * Get APM client
   */
  getClient(): any {
    return this.client;
  }
}

/**
 * Create APM integration from environment
 */
export function createAPMIntegration(): APMIntegration | null {
  const provider = (process.env.APM_PROVIDER as APMProvider) || 'datadog';
  const enabled = process.env.APM_ENABLED === 'true';

  if (!enabled) {
    return null;
  }

  const config: APMConfig = {
    provider,
    enabled,
    serviceName: process.env.SERVICE_NAME || 'rideflow',
    environment: process.env.NODE_ENV || 'development',
    apiKey: process.env.APM_API_KEY,
    endpoint: process.env.APM_ENDPOINT,
    sampleRate: parseFloat(process.env.APM_SAMPLE_RATE || '1.0'),
    logLevel: (process.env.APM_LOG_LEVEL as any) || 'info',
  };

  return new APMIntegration(config);
}

/**
 * Express middleware for APM
 */
export function apmMiddleware(apm: APMIntegration | null) {
  return (req: any, res: any, next: any) => {
    if (!apm) {
      return next();
    }

    const transaction = apm.startTransaction(
      `${req.method} ${req.route?.path || req.path}`,
      'request',
      {
        'http.method': req.method,
        'http.url': req.url,
        'http.host': req.hostname,
      }
    );

    res.on('finish', () => {
      apm.addCustomAttributes({
        'http.status_code': res.statusCode,
        'http.response_time': Date.now() - req.startTime,
      });

      apm.endTransaction(transaction, res.statusCode < 400);
    });

    next();
  };
}

// Export singleton
export const apmIntegration = createAPMIntegration();
