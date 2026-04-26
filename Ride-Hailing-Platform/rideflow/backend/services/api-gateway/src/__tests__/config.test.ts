import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';

describe('Config Module', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  describe('Port Configuration', () => {
    it('should use default port when PORT is not set', async () => {
      delete process.env.PORT;
      const { config } = await import('../config');

      expect(config.port).toBe(3000);
    });

    it('should parse PORT from environment variable', async () => {
      process.env.PORT = '4000';
      const { config } = await import('../config');

      expect(config.port).toBe(4000);
    });

    it('should handle invalid PORT gracefully', async () => {
      process.env.PORT = 'invalid';
      const { config } = await import('../config');

      expect(config.port).toBe(NaN);
    });

    it('should handle empty PORT string', async () => {
      process.env.PORT = '';
      const { config } = await import('../config');

      expect(config.port).toBe(3000);
    });
  });

  describe('Node Environment', () => {
    it('should use default nodeEnv when NODE_ENV is not set', async () => {
      delete process.env.NODE_ENV;
      const { config } = await import('../config');

      expect(config.nodeEnv).toBe('development');
    });

    it('should read NODE_ENV from environment', async () => {
      process.env.NODE_ENV = 'production';
      const { config } = await import('../config');

      expect(config.nodeEnv).toBe('production');
    });

    it('should accept test environment', async () => {
      process.env.NODE_ENV = 'test';
      const { config } = await import('../config');

      expect(config.nodeEnv).toBe('test');
    });
  });

  describe('JWT Secret', () => {
    it('should use default secret when JWT_SECRET is not set', async () => {
      delete process.env.JWT_SECRET;
      const { config } = await import('../config');

      expect(config.jwtSecret).toBe('your-secret-key');
    });

    it('should read JWT_SECRET from environment', async () => {
      process.env.JWT_SECRET = 'my-super-secret-key';
      const { config } = await import('../config');

      expect(config.jwtSecret).toBe('my-super-secret-key');
    });
  });

  describe('CORS Origins', () => {
    it('should use default origins when CORS_ORIGINS is not set', async () => {
      delete process.env.CORS_ORIGINS;
      const { config } = await import('../config');

      expect(config.corsOrigins).toEqual([
        'http://localhost:3000',
        'http://localhost:5173',
        'http://localhost:5174',
        'http://localhost:5175',
      ]);
    });

    it('should parse comma-separated CORS_ORIGINS', async () => {
      process.env.CORS_ORIGINS = 'http://example.com,http://another.com';
      const { config } = await import('../config');

      expect(config.corsOrigins).toEqual([
        'http://example.com',
        'http://another.com',
      ]);
    });

    it('should handle single CORS origin', async () => {
      process.env.CORS_ORIGINS = 'http://single-origin.com';
      const { config } = await import('../config');

      expect(config.corsOrigins).toEqual(['http://single-origin.com']);
    });
  });

  describe('Redis Configuration', () => {
    it('should use default Redis URL when REDIS_URL is not set', async () => {
      delete process.env.REDIS_URL;
      const { config } = await import('../config');

      expect(config.redis.url).toBe('redis://localhost:6379');
    });

    it('should read REDIS_URL from environment', async () => {
      process.env.REDIS_URL = 'redis://custom-redis:6380';
      const { config } = await import('../config');

      expect(config.redis.url).toBe('redis://custom-redis:6380');
    });
  });

  describe('Service URLs', () => {
    it('should have default URL for auth service', async () => {
      delete process.env.AUTH_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.auth).toBe('http://localhost:3001');
    });

    it('should read AUTH_SERVICE_URL from environment', async () => {
      process.env.AUTH_SERVICE_URL = 'http://auth-service:3001';
      const { config } = await import('../config');

      expect(config.services.auth).toBe('http://auth-service:3001');
    });

    it('should have default URL for user service', async () => {
      delete process.env.USER_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.user).toBe('http://localhost:3002');
    });

    it('should have default URL for driver service', async () => {
      delete process.env.DRIVER_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.driver).toBe('http://localhost:3003');
    });

    it('should have default URL for notification service', async () => {
      delete process.env.NOTIFICATION_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.notification).toBe('http://localhost:3004');
    });

    it('should have default URL for pricing service', async () => {
      delete process.env.PRICING_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.pricing).toBe('http://localhost:3005');
    });

    it('should have default URL for payment service', async () => {
      delete process.env.PAYMENT_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.payment).toBe('http://localhost:3006');
    });

    it('should have default URL for matching service', async () => {
      delete process.env.MATCHING_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.matching).toBe('http://localhost:3007');
    });

    it('should have default URL for ride service', async () => {
      delete process.env.RIDE_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.ride).toBe('http://localhost:3010');
    });

    it('should have default URL for negotiation service', async () => {
      delete process.env.NEGOTIATION_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.negotiation).toBe('http://localhost:3011');
    });

    it('should have default URL for loyalty service', async () => {
      delete process.env.LOYALTY_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.loyalty).toBe('http://localhost:3012');
    });

    it('should have default URL for admin service', async () => {
      delete process.env.ADMIN_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.admin).toBe('http://localhost:3013');
    });

    it('should have default URL for safety service', async () => {
      delete process.env.SAFETY_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.safety).toBe('http://localhost:3014');
    });

    it('should have default URL for subscription service', async () => {
      delete process.env.SUBSCRIPTION_SERVICE_URL;
      const { config } = await import('../config');

      expect(config.services.subscription).toBe('http://localhost:3015');
    });

    it('should override all service URLs from environment', async () => {
      process.env.AUTH_SERVICE_URL = 'http://auth:3001';
      process.env.USER_SERVICE_URL = 'http://user:3002';
      process.env.DRIVER_SERVICE_URL = 'http://driver:3003';

      const { config } = await import('../config');

      expect(config.services.auth).toBe('http://auth:3001');
      expect(config.services.user).toBe('http://user:3002');
      expect(config.services.driver).toBe('http://driver:3003');
    });
  });

  describe('Rate Limit Configuration', () => {
    it('should use default windowMs when RATE_LIMIT_WINDOW_MS is not set', async () => {
      delete process.env.RATE_LIMIT_WINDOW_MS;
      const { config } = await import('../config');

      expect(config.rateLimit.windowMs).toBe(60000);
    });

    it('should parse RATE_LIMIT_WINDOW_MS from environment', async () => {
      process.env.RATE_LIMIT_WINDOW_MS = '120000';
      const { config } = await import('../config');

      expect(config.rateLimit.windowMs).toBe(120000);
    });

    it('should use default max when RATE_LIMIT_MAX is not set', async () => {
      delete process.env.RATE_LIMIT_MAX;
      const { config } = await import('../config');

      expect(config.rateLimit.max).toBe(100);
    });

    it('should parse RATE_LIMIT_MAX from environment', async () => {
      process.env.RATE_LIMIT_MAX = '200';
      const { config } = await import('../config');

      expect(config.rateLimit.max).toBe(200);
    });
  });

  describe('Config Object Structure', () => {
    it('should have all required top-level properties', async () => {
      const { config } = await import('../config');

      expect(config).toHaveProperty('port');
      expect(config).toHaveProperty('nodeEnv');
      expect(config).toHaveProperty('jwtSecret');
      expect(config).toHaveProperty('corsOrigins');
      expect(config).toHaveProperty('redis');
      expect(config).toHaveProperty('services');
      expect(config).toHaveProperty('rateLimit');
    });

    it('should have all service URLs', async () => {
      const { config } = await import('../config');

      const expectedServices = [
        'auth', 'user', 'driver', 'notification', 'pricing',
        'payment', 'matching', 'ride', 'negotiation', 'loyalty',
        'admin', 'safety', 'subscription'
      ];

      expectedServices.forEach(service => {
        expect(config.services).toHaveProperty(service);
      });
    });

    it('should have correct type for port', async () => {
      process.env.PORT = '3000';
      const { config } = await import('../config');

      expect(typeof config.port).toBe('number');
    });

    it('should have correct type for corsOrigins', async () => {
      const { config } = await import('../config');

      expect(Array.isArray(config.corsOrigins)).toBe(true);
    });
  });

  describe('Environment Variable Edge Cases', () => {
    it('should handle whitespace in environment variables', async () => {
      process.env.JWT_SECRET = '  secret-with-spaces  ';
      const { config } = await import('../config');

      // Note: This tests current behavior - values are not trimmed
      expect(config.jwtSecret).toBe('  secret-with-spaces  ');
    });

    it('should handle empty CORS_ORIGINS', async () => {
      process.env.CORS_ORIGINS = '';
      const { config } = await import('../config');

      // Empty string split results in array with empty string
      expect(config.corsOrigins).toEqual(['']);
    });

    it('should handle numeric strings for rate limit', async () => {
      process.env.RATE_LIMIT_MAX = '0';
      const { config } = await import('../config');

      expect(config.rateLimit.max).toBe(0);
    });
  });
});
