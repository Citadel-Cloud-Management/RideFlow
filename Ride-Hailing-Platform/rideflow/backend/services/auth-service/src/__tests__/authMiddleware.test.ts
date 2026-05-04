import { jest } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';

// Mock dependencies before imports
jest.unstable_mockModule('../services/tokenService', () => ({
  tokenService: {
    verifyAccessToken: jest.fn(),
  },
}));

jest.unstable_mockModule('../services/authService', () => ({
  authService: {
    verifySession: jest.fn(),
  },
}));

jest.unstable_mockModule('../config/logger', () => ({
  logger: {
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}));

// Import after mocks
const { tokenService } = await import('../services/tokenService');
const { authService } = await import('../services/authService');
const {
  authenticate,
  optionalAuth,
  requireRole,
  requireAdmin,
  requireDriver,
  requireSelf,
} = await import('../middleware/auth');

// Helper to create mock request
function createMockRequest(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    cookies: {},
    params: {},
    user: undefined,
    ...overrides,
  } as unknown as Request;
}

function createMockResponse(): Response {
  return {} as Response;
}

describe('Auth Middleware', () => {
  let next: NextFunction;

  beforeEach(() => {
    jest.clearAllMocks();
    next = jest.fn();
  });

  const validPayload = {
    userId: 'user-123',
    sessionId: 'session-456',
    role: 'RIDER' as const,
    email: 'test@example.com',
  };

  describe('authenticate', () => {
    it('authenticates successfully with Bearer token', async () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer valid-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockResolvedValue(validPayload);
      (authService.verifySession as jest.Mock).mockResolvedValue(true);

      await authenticate(req, createMockResponse(), next);

      expect(tokenService.verifyAccessToken).toHaveBeenCalledWith('valid-token');
      expect(authService.verifySession).toHaveBeenCalledWith(validPayload);
      expect(req.user).toEqual(validPayload);
      expect(next).toHaveBeenCalledWith();
    });

    it('authenticates successfully with httpOnly cookie', async () => {
      const req = createMockRequest({
        cookies: { rf_access_token: 'cookie-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockResolvedValue(validPayload);
      (authService.verifySession as jest.Mock).mockResolvedValue(true);

      await authenticate(req, createMockResponse(), next);

      expect(tokenService.verifyAccessToken).toHaveBeenCalledWith('cookie-token');
      expect(req.user).toEqual(validPayload);
      expect(next).toHaveBeenCalledWith();
    });

    it('prefers Authorization header over cookie', async () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer header-token' },
        cookies: { rf_access_token: 'cookie-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockResolvedValue(validPayload);
      (authService.verifySession as jest.Mock).mockResolvedValue(true);

      await authenticate(req, createMockResponse(), next);

      expect(tokenService.verifyAccessToken).toHaveBeenCalledWith('header-token');
    });

    it('calls next with error when no token provided', async () => {
      const req = createMockRequest();

      await authenticate(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'No authentication token provided',
      }));
    });

    it('calls next with error when token verification fails', async () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer invalid-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockRejectedValue(
        new Error('Token expired')
      );

      await authenticate(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.any(Error));
    });

    it('calls next with error when session is revoked', async () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer valid-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockResolvedValue(validPayload);
      (authService.verifySession as jest.Mock).mockResolvedValue(false);

      await authenticate(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Session expired or revoked',
      }));
    });

    it('does not set req.user when authentication fails', async () => {
      const req = createMockRequest();

      await authenticate(req, createMockResponse(), next);

      expect(req.user).toBeUndefined();
    });
  });

  describe('optionalAuth', () => {
    it('attaches user when valid token is present', async () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer valid-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockResolvedValue(validPayload);
      (authService.verifySession as jest.Mock).mockResolvedValue(true);

      await optionalAuth(req, createMockResponse(), next);

      expect(req.user).toEqual(validPayload);
      expect(next).toHaveBeenCalledWith();
    });

    it('proceeds without error when no token present', async () => {
      const req = createMockRequest();

      await optionalAuth(req, createMockResponse(), next);

      expect(req.user).toBeUndefined();
      expect(next).toHaveBeenCalledWith();
    });

    it('proceeds without user when token is invalid', async () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer bad-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockRejectedValue(
        new Error('Invalid token')
      );

      await optionalAuth(req, createMockResponse(), next);

      expect(req.user).toBeUndefined();
      expect(next).toHaveBeenCalledWith();
    });

    it('does not attach user when session is invalid', async () => {
      const req = createMockRequest({
        headers: { authorization: 'Bearer valid-token' },
      });
      (tokenService.verifyAccessToken as jest.Mock).mockResolvedValue(validPayload);
      (authService.verifySession as jest.Mock).mockResolvedValue(false);

      await optionalAuth(req, createMockResponse(), next);

      expect(req.user).toBeUndefined();
      expect(next).toHaveBeenCalledWith();
    });
  });

  describe('requireRole', () => {
    it('allows access when user has required role', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'ADMIN' as any };

      const middleware = requireRole('ADMIN' as any);
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('allows access when user has one of multiple allowed roles', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'DRIVER' as any };

      const middleware = requireRole('DRIVER' as any, 'ADMIN' as any);
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('calls next with error when user role is not allowed', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'RIDER' as any };

      const middleware = requireRole('ADMIN' as any);
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Insufficient permissions',
      }));
    });

    it('calls next with error when user is not authenticated', () => {
      const req = createMockRequest();

      const middleware = requireRole('ADMIN' as any);
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Authentication required',
      }));
    });
  });

  describe('requireAdmin', () => {
    it('allows admin users', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'ADMIN' as any };

      requireAdmin(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('rejects non-admin users', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'RIDER' as any };

      requireAdmin(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Insufficient permissions',
      }));
    });
  });

  describe('requireDriver', () => {
    it('allows driver users', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'DRIVER' as any };

      requireDriver(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('allows admin users to access driver resources', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'ADMIN' as any };

      requireDriver(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('rejects rider users', () => {
      const req = createMockRequest();
      req.user = { ...validPayload, role: 'RIDER' as any };

      requireDriver(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Insufficient permissions',
      }));
    });
  });

  describe('requireSelf', () => {
    it('allows user to access their own resources', () => {
      const req = createMockRequest({
        params: { userId: 'user-123' },
      });
      req.user = { ...validPayload, userId: 'user-123' };

      const middleware = requireSelf();
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('blocks user from accessing other user resources', () => {
      const req = createMockRequest({
        params: { userId: 'other-user-789' },
      });
      req.user = { ...validPayload, userId: 'user-123' };

      const middleware = requireSelf();
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'You can only access your own resources',
      }));
    });

    it('allows admin to access any user resources', () => {
      const req = createMockRequest({
        params: { userId: 'other-user-789' },
      });
      req.user = { ...validPayload, userId: 'admin-001', role: 'ADMIN' as any };

      const middleware = requireSelf();
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('uses custom param name for resource ID', () => {
      const req = createMockRequest({
        params: { driverId: 'user-123' },
      });
      req.user = { ...validPayload, userId: 'user-123' };

      const middleware = requireSelf('driverId');
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith();
    });

    it('calls next with error when user is not authenticated', () => {
      const req = createMockRequest({
        params: { userId: 'user-123' },
      });

      const middleware = requireSelf();
      middleware(req, createMockResponse(), next);

      expect(next).toHaveBeenCalledWith(expect.objectContaining({
        message: 'Authentication required',
      }));
    });
  });
});
