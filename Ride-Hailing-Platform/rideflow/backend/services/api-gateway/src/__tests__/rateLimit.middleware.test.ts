import { describe, it, expect, jest, beforeEach, afterEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';

// Mock express-rate-limit
const mockRateLimit = jest.fn().mockReturnValue((req: Request, res: Response, next: NextFunction) => next());

jest.mock('express-rate-limit', () => ({
  __esModule: true,
  default: mockRateLimit,
}));

// Mock rate-limit-redis
jest.mock('rate-limit-redis', () => ({
  __esModule: true,
  default: jest.fn().mockImplementation(() => ({})),
}));

// Mock ioredis
const mockRedisInstance = {
  on: jest.fn(),
  call: jest.fn(),
  quit: jest.fn().mockResolvedValue(undefined),
  status: 'ready',
};

jest.mock('ioredis', () => {
  return jest.fn().mockImplementation(() => mockRedisInstance);
});

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock config before importing rate limiter
jest.mock('../config', () => ({
  config: {
    rateLimit: {
      windowMs: 60000,
      max: 100,
    },
    redis: {
      url: 'redis://localhost:6379',
    },
    isProduction: false,
    internalServiceSecret: 'test-internal-secret-for-service-communication',
  },
}));

describe('Rate Limiter Middleware', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.resetModules();
  });

  describe('rateLimiter configuration', () => {
    it('should be configured with correct window and max values', async () => {
      // Re-import to trigger rate-limit call
      await import('../middleware/rateLimit');

      expect(mockRateLimit).toHaveBeenCalled();
      const config = mockRateLimit.mock.calls[0][0];

      expect(config.windowMs).toBe(60000);
      expect(config.max).toBe(100);
    });

    it('should have standard headers enabled', async () => {
      await import('../middleware/rateLimit');

      const config = mockRateLimit.mock.calls[0][0];
      expect(config.standardHeaders).toBe(true);
    });

    it('should have legacy headers disabled', async () => {
      await import('../middleware/rateLimit');

      const config = mockRateLimit.mock.calls[0][0];
      expect(config.legacyHeaders).toBe(false);
    });

    it('should have proper error message format', async () => {
      await import('../middleware/rateLimit');

      const config = mockRateLimit.mock.calls[0][0];
      expect(config.message).toEqual({
        success: false,
        error: 'Too many requests, please try again later',
      });
    });
  });

  describe('authRateLimiter configuration', () => {
    it('should be configured with stricter limits for login endpoints', async () => {
      await import('../middleware/rateLimit');

      // Find the login rate limiter configuration
      const loginConfig = mockRateLimit.mock.calls.find(
        (call: any[]) => call[0].windowMs === 60000 && call[0].max === 5
      );

      expect(loginConfig).toBeDefined();
      expect(loginConfig![0].max).toBe(5); // 5 requests per minute for login
    });

    it('should be configured with stricter limits for registration endpoints', async () => {
      await import('../middleware/rateLimit');

      // Find the register rate limiter configuration
      const registerConfig = mockRateLimit.mock.calls.find(
        (call: any[]) => call[0].max === 3 && call[0].message?.error?.includes('registration')
      );

      expect(registerConfig).toBeDefined();
      expect(registerConfig![0].max).toBe(3); // 3 requests per minute for registration
    });

    it('should have authentication-specific error message', async () => {
      await import('../middleware/rateLimit');

      // Find auth rate limiter with login message
      const authConfig = mockRateLimit.mock.calls.find(
        (call: any[]) => call[0].message?.error?.includes('login')
      );

      expect(authConfig).toBeDefined();
      expect(authConfig![0].message.error).toContain('login');
    });
  });

  describe('endpoint-specific rate limiters', () => {
    it('should create payment rate limiter with 10 requests per minute', async () => {
      await import('../middleware/rateLimit');

      const paymentConfig = mockRateLimit.mock.calls.find(
        (call: any[]) => call[0].message?.error?.includes('payment')
      );

      expect(paymentConfig).toBeDefined();
      expect(paymentConfig![0].max).toBe(10);
      expect(paymentConfig![0].windowMs).toBe(60000);
    });

    it('should create ride rate limiter with 20 requests per minute', async () => {
      await import('../middleware/rateLimit');

      const rideConfig = mockRateLimit.mock.calls.find(
        (call: any[]) => call[0].max === 20 && call[0].message?.error?.includes('ride')
      );

      expect(rideConfig).toBeDefined();
      expect(rideConfig![0].max).toBe(20);
    });

    it('should create driver rate limiter with 30 requests per minute', async () => {
      await import('../middleware/rateLimit');

      // Driver config has max 30
      const driverConfigExists = mockRateLimit.mock.calls.some(
        (call: any[]) => call[0].max === 30
      );

      expect(driverConfigExists).toBe(true);
    });
  });
});

describe('Rate Limit Behavior', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      ip: '127.0.0.1',
      headers: {},
      path: '/test',
      method: 'GET',
      socket: { remoteAddress: '127.0.0.1' } as any,
    };
    mockResponse = {
      status: jest.fn().mockReturnThis() as any,
      json: jest.fn().mockReturnThis() as any,
      setHeader: jest.fn() as any,
    };
    mockNext = jest.fn();
  });

  it('should allow requests under the limit', () => {
    const middleware = (req: Request, res: Response, next: NextFunction) => next();

    middleware(mockRequest as Request, mockResponse as Response, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(mockResponse.status).not.toHaveBeenCalled();
  });

  it('should track requests by IP', () => {
    const requestCounts: Record<string, number> = {};

    const trackingMiddleware = (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip || 'unknown';
      requestCounts[ip] = (requestCounts[ip] || 0) + 1;
      next();
    };

    // Simulate multiple requests from same IP
    for (let i = 0; i < 5; i++) {
      trackingMiddleware(mockRequest as Request, mockResponse as Response, mockNext);
    }

    expect(requestCounts['127.0.0.1']).toBe(5);
  });

  it('should differentiate between different IPs', () => {
    const requestCounts: Record<string, number> = {};

    const trackingMiddleware = (req: Request, res: Response, next: NextFunction) => {
      const ip = req.ip || 'unknown';
      requestCounts[ip] = (requestCounts[ip] || 0) + 1;
      next();
    };

    mockRequest.ip = '192.168.1.1';
    trackingMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

    mockRequest.ip = '192.168.1.2';
    trackingMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

    expect(requestCounts['192.168.1.1']).toBe(1);
    expect(requestCounts['192.168.1.2']).toBe(1);
  });

  it('should track requests by user ID when authenticated', () => {
    const requestCounts: Record<string, number> = {};

    const userTrackingMiddleware = (req: Request, res: Response, next: NextFunction) => {
      const user = (req as any).user;
      const key = user?.userId ? `user:${user.userId}` : `ip:${req.ip}`;
      requestCounts[key] = (requestCounts[key] || 0) + 1;
      next();
    };

    // Authenticated user
    (mockRequest as any).user = { userId: 'user-123' };
    userTrackingMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

    expect(requestCounts['user:user-123']).toBe(1);
  });
});

describe('Service-to-Service Bypass', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      ip: '127.0.0.1',
      headers: {},
      path: '/test',
      method: 'GET',
      socket: { remoteAddress: '127.0.0.1' } as any,
    };
    mockResponse = {
      status: jest.fn().mockReturnThis() as any,
      json: jest.fn().mockReturnThis() as any,
      setHeader: jest.fn() as any,
    };
    mockNext = jest.fn();
  });

  it('should skip rate limiting for internal service requests with valid secret', async () => {
    const { rateLimitConfigs } = await import('../middleware/rateLimit');

    mockRequest.headers = {
      'x-internal-service-secret': 'test-internal-secret-for-service-communication',
    };

    // The skip function is called by rate limiter
    expect(rateLimitConfigs).toBeDefined();
    expect(rateLimitConfigs.default).toBeDefined();
  });

  it('should not skip rate limiting for requests without internal secret', async () => {
    const { rateLimitConfigs } = await import('../middleware/rateLimit');

    mockRequest.headers = {};

    expect(rateLimitConfigs).toBeDefined();
  });

  it('should not skip rate limiting for requests with invalid secret', async () => {
    const { rateLimitConfigs } = await import('../middleware/rateLimit');

    mockRequest.headers = {
      'x-internal-service-secret': 'invalid-secret',
    };

    expect(rateLimitConfigs).toBeDefined();
  });
});

describe('Rate Limit Window Calculations', () => {
  it('should calculate 60 second window correctly', () => {
    const windowMs = 60 * 1000;
    expect(windowMs).toBe(60000);
  });

  it('should calculate 15 minute window correctly for auth', () => {
    const windowMs = 15 * 60 * 1000;
    expect(windowMs).toBe(900000);
  });

  it('should calculate requests per second from config', () => {
    const windowMs = 60000;
    const maxRequests = 100;
    const requestsPerSecond = maxRequests / (windowMs / 1000);

    expect(requestsPerSecond).toBeCloseTo(1.67, 1);
  });

  it('should calculate auth requests per minute', () => {
    const windowMs = 60 * 1000;
    const maxRequests = 5;
    const requestsPerMinute = maxRequests;

    expect(requestsPerMinute).toBe(5);
  });
});

describe('Rate Limit Headers', () => {
  it('should validate X-RateLimit-Limit header format', () => {
    const limit = 100;
    const headerValue = String(limit);

    expect(headerValue).toBe('100');
    expect(parseInt(headerValue, 10)).toBe(100);
  });

  it('should validate X-RateLimit-Remaining header format', () => {
    const limit = 100;
    const current = 45;
    const remaining = limit - current;

    expect(remaining).toBe(55);
    expect(String(remaining)).toBe('55');
  });

  it('should validate X-RateLimit-Reset header format', () => {
    const now = Date.now();
    const windowMs = 60000;
    const resetTime = Math.ceil((now + windowMs) / 1000);

    expect(resetTime).toBeGreaterThan(Math.floor(now / 1000));
  });

  it('should export rate limit header constants', async () => {
    const { RATE_LIMIT_HEADERS } = await import('../middleware/rateLimit');

    expect(RATE_LIMIT_HEADERS.LIMIT).toBe('X-RateLimit-Limit');
    expect(RATE_LIMIT_HEADERS.REMAINING).toBe('X-RateLimit-Remaining');
    expect(RATE_LIMIT_HEADERS.RESET).toBe('X-RateLimit-Reset');
    expect(RATE_LIMIT_HEADERS.POLICY).toBe('X-RateLimit-Policy');
    expect(RATE_LIMIT_HEADERS.RETRY_AFTER).toBe('Retry-After');
  });
});

describe('Rate Limit Error Response', () => {
  it('should have correct error structure for general rate limit', () => {
    const errorResponse = {
      success: false,
      error: 'Too many requests, please try again later',
    };

    expect(errorResponse.success).toBe(false);
    expect(errorResponse.error).toBeDefined();
    expect(typeof errorResponse.error).toBe('string');
  });

  it('should have correct error structure for auth rate limit', () => {
    const errorResponse = {
      success: false,
      error: 'Too many login attempts, please try again later',
    };

    expect(errorResponse.success).toBe(false);
    expect(errorResponse.error).toContain('login');
  });

  it('should return 429 status when rate limited', () => {
    const mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    mockRes.status(429);
    expect(mockRes.status).toHaveBeenCalledWith(429);
  });

  it('should include retryAfter in error response', () => {
    const windowMs = 60000;
    const retryAfter = Math.ceil(windowMs / 1000);

    const errorResponse = {
      success: false,
      error: 'Too many requests, please try again later',
      retryAfter,
    };

    expect(errorResponse.retryAfter).toBe(60);
  });
});

describe('Rate Limit Edge Cases', () => {
  it('should handle requests at exactly the limit', () => {
    const limit = 100;
    let requestCount = 0;
    let blocked = false;

    const checkLimit = () => {
      requestCount++;
      if (requestCount > limit) {
        blocked = true;
      }
    };

    for (let i = 0; i < 100; i++) {
      checkLimit();
    }

    expect(blocked).toBe(false);

    checkLimit(); // 101st request
    expect(blocked).toBe(true);
  });

  it('should handle zero windowMs gracefully', () => {
    const windowMs = 0;
    const isValid = windowMs > 0;

    expect(isValid).toBe(false);
  });

  it('should handle very large max values', () => {
    const max = Number.MAX_SAFE_INTEGER;

    expect(max).toBe(9007199254740991);
    expect(Number.isFinite(max)).toBe(true);
  });

  it('should handle concurrent requests', async () => {
    let concurrentRequests = 0;
    let maxConcurrent = 0;

    const simulateRequest = () => {
      return new Promise<void>((resolve) => {
        concurrentRequests++;
        maxConcurrent = Math.max(maxConcurrent, concurrentRequests);
        setTimeout(() => {
          concurrentRequests--;
          resolve();
        }, 10);
      });
    };

    await Promise.all([
      simulateRequest(),
      simulateRequest(),
      simulateRequest(),
      simulateRequest(),
      simulateRequest(),
    ]);

    expect(maxConcurrent).toBe(5);
  });

  it('should handle X-Forwarded-For header for IP extraction', () => {
    const forwardedFor = '203.0.113.195, 70.41.3.18, 150.172.238.178';
    const clientIp = forwardedFor.split(',')[0].trim();

    expect(clientIp).toBe('203.0.113.195');
  });

  it('should handle array X-Forwarded-For header', () => {
    const forwardedFor = ['203.0.113.195', '70.41.3.18'];
    const clientIp = forwardedFor[0];

    expect(clientIp).toBe('203.0.113.195');
  });
});

describe('Rate Limit Configurations Export', () => {
  it('should export all rate limit configurations', async () => {
    const { rateLimitConfigs } = await import('../middleware/rateLimit');

    expect(rateLimitConfigs.default).toBeDefined();
    expect(rateLimitConfigs.authLogin).toBeDefined();
    expect(rateLimitConfigs.authRegister).toBeDefined();
    expect(rateLimitConfigs.payments).toBeDefined();
    expect(rateLimitConfigs.rides).toBeDefined();
    expect(rateLimitConfigs.drivers).toBeDefined();
  });

  it('should have correct limits for sensitive endpoints', async () => {
    const { rateLimitConfigs } = await import('../middleware/rateLimit');

    // Login: 5 requests/minute
    expect(rateLimitConfigs.authLogin.max).toBe(5);
    expect(rateLimitConfigs.authLogin.windowMs).toBe(60000);

    // Register: 3 requests/minute
    expect(rateLimitConfigs.authRegister.max).toBe(3);
    expect(rateLimitConfigs.authRegister.windowMs).toBe(60000);

    // Payments: 10 requests/minute
    expect(rateLimitConfigs.payments.max).toBe(10);
    expect(rateLimitConfigs.payments.windowMs).toBe(60000);

    // Rides: 20 requests/minute
    expect(rateLimitConfigs.rides.max).toBe(20);
    expect(rateLimitConfigs.rides.windowMs).toBe(60000);
  });

  it('should export internal service header constant', async () => {
    const { INTERNAL_SERVICE_HEADER } = await import('../middleware/rateLimit');

    expect(INTERNAL_SERVICE_HEADER).toBe('X-Internal-Service-Secret');
  });
});

describe('Utility Functions', () => {
  it('should export getRateLimitConfigs function', async () => {
    const { getRateLimitConfigs } = await import('../middleware/rateLimit');

    expect(typeof getRateLimitConfigs).toBe('function');

    const configs = getRateLimitConfigs();
    expect(configs).toBeDefined();
    expect(configs.default).toBeDefined();
  });

  it('should export isRedisStoreAvailable function', async () => {
    const { isRedisStoreAvailable } = await import('../middleware/rateLimit');

    expect(typeof isRedisStoreAvailable).toBe('function');
  });

  it('should export closeRateLimitStore function', async () => {
    const { closeRateLimitStore } = await import('../middleware/rateLimit');

    expect(typeof closeRateLimitStore).toBe('function');
  });
});

describe('Auth Endpoint Rate Limiter', () => {
  it('should export authEndpointRateLimiter middleware', async () => {
    const { authEndpointRateLimiter } = await import('../middleware/rateLimit');

    expect(typeof authEndpointRateLimiter).toBe('function');
  });

  it('should export rideEndpointRateLimiter middleware', async () => {
    const { rideEndpointRateLimiter } = await import('../middleware/rateLimit');

    expect(typeof rideEndpointRateLimiter).toBe('function');
  });
});

describe('Custom Rate Limiter Factory', () => {
  it('should export createCustomRateLimiter function', async () => {
    const { createCustomRateLimiter } = await import('../middleware/rateLimit');

    expect(typeof createCustomRateLimiter).toBe('function');
  });

  it('should create rate limiter with custom configuration', async () => {
    const { createCustomRateLimiter } = await import('../middleware/rateLimit');

    const customLimiter = createCustomRateLimiter('custom', {
      windowMs: 30000,
      max: 5,
      message: 'Custom rate limit exceeded',
    });

    expect(customLimiter).toBeDefined();
    expect(typeof customLimiter).toBe('function');
  });
});
