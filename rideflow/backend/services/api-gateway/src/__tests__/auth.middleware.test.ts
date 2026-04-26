import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

// Mock jsonwebtoken
jest.mock('jsonwebtoken');

// Mock logger
jest.mock('../utils/logger', () => ({
  logger: {
    warn: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    error: jest.fn(),
  },
}));

// Mock config
jest.mock('../config', () => ({
  config: {
    jwtSecret: 'test-jwt-secret',
  },
}));

// Import after mocks are set up
import { authMiddleware, optionalAuthMiddleware } from '../middleware/auth';

describe('Auth Middleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = {
      headers: {},
    };
    mockResponse = {
      status: jest.fn().mockReturnThis() as any,
      json: jest.fn().mockReturnThis() as any,
    };
    mockNext = jest.fn();
    jest.clearAllMocks();
  });

  describe('authMiddleware', () => {
    it('should return 401 when no authorization header is present', () => {
      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Authorization token required',
      });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should return 401 when authorization header does not start with Bearer', () => {
      mockRequest.headers = { authorization: 'Basic some-token' };

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Authorization token required',
      });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should return 401 when Bearer token is empty', () => {
      mockRequest.headers = { authorization: 'Bearer ' };

      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('jwt must be provided');
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Invalid or expired token',
      });
    });

    it('should return 401 when token is invalid', () => {
      mockRequest.headers = { authorization: 'Bearer invalid-token' };

      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('invalid token');
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Invalid or expired token',
      });
      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should return 401 when token is expired', () => {
      mockRequest.headers = { authorization: 'Bearer expired-token' };

      (jwt.verify as jest.Mock).mockImplementation(() => {
        const error = new Error('jwt expired');
        (error as any).name = 'TokenExpiredError';
        throw error;
      });

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Invalid or expired token',
      });
    });

    it('should call next and set user when token is valid', () => {
      const mockPayload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
      };

      mockRequest.headers = { authorization: 'Bearer valid-token' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect((mockRequest as any).user).toEqual(mockPayload);
      expect(mockRequest.headers!['x-user-id']).toBe('user-123');
      expect(mockRequest.headers!['x-user-email']).toBe('test@example.com');
      expect(mockRequest.headers!['x-user-role']).toBe('rider');
    });

    it('should forward user info headers to downstream services', () => {
      const mockPayload = {
        userId: 'driver-456',
        email: 'driver@example.com',
        role: 'driver',
      };

      mockRequest.headers = { authorization: 'Bearer valid-token' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockRequest.headers!['x-user-id']).toBe('driver-456');
      expect(mockRequest.headers!['x-user-email']).toBe('driver@example.com');
      expect(mockRequest.headers!['x-user-role']).toBe('driver');
    });

    it('should handle admin role correctly', () => {
      const mockPayload = {
        userId: 'admin-789',
        email: 'admin@example.com',
        role: 'admin',
      };

      mockRequest.headers = { authorization: 'Bearer admin-token' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect((mockRequest as any).user.role).toBe('admin');
    });
  });

  describe('optionalAuthMiddleware', () => {
    it('should call next when no authorization header is present', () => {
      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect((mockRequest as any).user).toBeUndefined();
    });

    it('should call next when authorization header does not start with Bearer', () => {
      mockRequest.headers = { authorization: 'Basic some-token' };

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect((mockRequest as any).user).toBeUndefined();
    });

    it('should call next without user when token is invalid', () => {
      mockRequest.headers = { authorization: 'Bearer invalid-token' };

      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('invalid token');
      });

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect((mockRequest as any).user).toBeUndefined();
    });

    it('should set user when token is valid', () => {
      const mockPayload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'rider',
      };

      mockRequest.headers = { authorization: 'Bearer valid-token' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect((mockRequest as any).user).toEqual(mockPayload);
      expect(mockRequest.headers!['x-user-id']).toBe('user-123');
    });

    it('should forward headers when token is valid', () => {
      const mockPayload = {
        userId: 'user-456',
        email: 'valid@example.com',
        role: 'rider',
      };

      mockRequest.headers = { authorization: 'Bearer valid-token' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockRequest.headers!['x-user-id']).toBe('user-456');
      expect(mockRequest.headers!['x-user-email']).toBe('valid@example.com');
      expect(mockRequest.headers!['x-user-role']).toBe('rider');
    });

    it('should not block request on expired token', () => {
      mockRequest.headers = { authorization: 'Bearer expired-token' };

      (jwt.verify as jest.Mock).mockImplementation(() => {
        throw new Error('jwt expired');
      });

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
    });
  });

  describe('Token Extraction', () => {
    it('should correctly extract token from Bearer header', () => {
      const mockPayload = { userId: 'user-123', email: 'test@example.com', role: 'rider' };
      mockRequest.headers = { authorization: 'Bearer my-test-token-123' };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(jwt.verify).toHaveBeenCalledWith('my-test-token-123', 'test-jwt-secret');
    });

    it('should handle tokens with special characters', () => {
      const mockPayload = { userId: 'user-123', email: 'test@example.com', role: 'rider' };
      const specialToken = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
      mockRequest.headers = { authorization: `Bearer ${specialToken}` };
      (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

      authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

      expect(jwt.verify).toHaveBeenCalledWith(specialToken, 'test-jwt-secret');
    });
  });
});

describe('JWT Payload Validation', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let mockNext: NextFunction;

  beforeEach(() => {
    mockRequest = { headers: {} };
    mockResponse = {
      status: jest.fn().mockReturnThis() as any,
      json: jest.fn().mockReturnThis() as any,
    };
    mockNext = jest.fn();
  });

  it('should handle payload with all required fields', () => {
    const mockPayload = {
      userId: 'user-123',
      email: 'complete@example.com',
      role: 'rider',
    };

    mockRequest.headers = { authorization: 'Bearer valid-token' };
    (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

    authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

    expect((mockRequest as any).user).toEqual(mockPayload);
    expect(mockNext).toHaveBeenCalled();
  });

  it('should handle payload with extra fields', () => {
    const mockPayload = {
      userId: 'user-123',
      email: 'extra@example.com',
      role: 'driver',
      iat: 1234567890,
      exp: 1234567890,
      permissions: ['read', 'write'],
    };

    mockRequest.headers = { authorization: 'Bearer valid-token' };
    (jwt.verify as jest.Mock).mockReturnValue(mockPayload);

    authMiddleware(mockRequest as Request, mockResponse as Response, mockNext);

    expect((mockRequest as any).user).toEqual(mockPayload);
  });
});
