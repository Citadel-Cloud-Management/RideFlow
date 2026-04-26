import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { authMiddleware, optionalAuthMiddleware } from '../../middleware/auth';
import { config } from '../../config';

describe('Authentication Middleware', () => {
  let mockRequest: Partial<Request>;
  let mockResponse: Partial<Response>;
  let nextFunction: NextFunction;

  beforeEach(() => {
    mockRequest = {
      headers: {},
    };
    mockResponse = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    nextFunction = jest.fn();
  });

  describe('authMiddleware', () => {
    it('should reject request without authorization header', () => {
      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Authorization token required',
      });
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should reject request with malformed authorization header', () => {
      mockRequest.headers = {
        authorization: 'InvalidFormat token123',
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Authorization token required',
      });
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should reject request with invalid JWT token', () => {
      mockRequest.headers = {
        authorization: 'Bearer invalid.token.here',
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Invalid or expired token',
      });
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should reject request with expired JWT token', () => {
      const expiredToken = jwt.sign(
        { userId: 'user-123', email: 'test@example.com', role: 'user' },
        config.jwtSecret,
        { expiresIn: '-1h' }
      );

      mockRequest.headers = {
        authorization: `Bearer ${expiredToken}`,
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(mockResponse.json).toHaveBeenCalledWith({
        success: false,
        error: 'Invalid or expired token',
      });
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should accept valid JWT token and call next', () => {
      const validToken = jwt.sign(
        { userId: 'user-123', email: 'test@example.com', role: 'user' },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      mockRequest.headers = {
        authorization: `Bearer ${validToken}`,
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
      expect(mockResponse.json).not.toHaveBeenCalled();
    });

    it('should attach user info to request object', () => {
      const payload = {
        userId: 'user-456',
        email: 'test@example.com',
        role: 'driver',
      };
      const validToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });

      mockRequest.headers = {
        authorization: `Bearer ${validToken}`,
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect((mockRequest as any).user).toEqual(
        expect.objectContaining({
          userId: 'user-456',
          email: 'test@example.com',
          role: 'driver',
        })
      );
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should forward user info in request headers', () => {
      const payload = {
        userId: 'user-789',
        email: 'admin@example.com',
        role: 'admin',
      };
      const validToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });

      mockRequest.headers = {
        authorization: `Bearer ${validToken}`,
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockRequest.headers['x-user-id']).toBe('user-789');
      expect(mockRequest.headers['x-user-email']).toBe('admin@example.com');
      expect(mockRequest.headers['x-user-role']).toBe('admin');
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should reject token signed with wrong secret', () => {
      const wrongToken = jwt.sign(
        { userId: 'user-123', email: 'test@example.com', role: 'user' },
        'wrong-secret-key',
        { expiresIn: '1h' }
      );

      mockRequest.headers = {
        authorization: `Bearer ${wrongToken}`,
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should handle token with missing Bearer prefix', () => {
      const validToken = jwt.sign(
        { userId: 'user-123', email: 'test@example.com', role: 'user' },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      mockRequest.headers = {
        authorization: validToken, // No "Bearer " prefix
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(nextFunction).not.toHaveBeenCalled();
    });

    it('should handle empty token after Bearer prefix', () => {
      mockRequest.headers = {
        authorization: 'Bearer ',
      };

      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockResponse.status).toHaveBeenCalledWith(401);
      expect(nextFunction).not.toHaveBeenCalled();
    });
  });

  describe('optionalAuthMiddleware', () => {
    it('should call next without authorization header', () => {
      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
      expect(mockResponse.json).not.toHaveBeenCalled();
    });

    it('should call next with malformed authorization header', () => {
      mockRequest.headers = {
        authorization: 'InvalidFormat token123',
      };

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
    });

    it('should call next with invalid token', () => {
      mockRequest.headers = {
        authorization: 'Bearer invalid.token.here',
      };

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(nextFunction).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
    });

    it('should attach user info with valid token', () => {
      const payload = {
        userId: 'user-123',
        email: 'test@example.com',
        role: 'user',
      };
      const validToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });

      mockRequest.headers = {
        authorization: `Bearer ${validToken}`,
      };

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect((mockRequest as any).user).toEqual(
        expect.objectContaining({
          userId: 'user-123',
          email: 'test@example.com',
          role: 'user',
        })
      );
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should forward user headers with valid token', () => {
      const payload = {
        userId: 'user-456',
        email: 'optional@example.com',
        role: 'driver',
      };
      const validToken = jwt.sign(payload, config.jwtSecret, { expiresIn: '1h' });

      mockRequest.headers = {
        authorization: `Bearer ${validToken}`,
      };

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect(mockRequest.headers['x-user-id']).toBe('user-456');
      expect(mockRequest.headers['x-user-email']).toBe('optional@example.com');
      expect(mockRequest.headers['x-user-role']).toBe('driver');
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should not attach user info with expired token', () => {
      const expiredToken = jwt.sign(
        { userId: 'user-123', email: 'test@example.com', role: 'user' },
        config.jwtSecret,
        { expiresIn: '-1h' }
      );

      mockRequest.headers = {
        authorization: `Bearer ${expiredToken}`,
      };

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect((mockRequest as any).user).toBeUndefined();
      expect(nextFunction).toHaveBeenCalled();
      expect(mockResponse.status).not.toHaveBeenCalled();
    });

    it('should continue without user info for wrong secret', () => {
      const wrongToken = jwt.sign(
        { userId: 'user-123', email: 'test@example.com', role: 'user' },
        'wrong-secret-key',
        { expiresIn: '1h' }
      );

      mockRequest.headers = {
        authorization: `Bearer ${wrongToken}`,
      };

      optionalAuthMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect((mockRequest as any).user).toBeUndefined();
      expect(nextFunction).toHaveBeenCalled();
    });
  });

  describe('User Roles', () => {
    it('should handle user role', () => {
      const token = jwt.sign(
        { userId: 'user-1', email: 'user@example.com', role: 'user' },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      mockRequest.headers = { authorization: `Bearer ${token}` };
      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect((mockRequest as any).user.role).toBe('user');
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should handle driver role', () => {
      const token = jwt.sign(
        { userId: 'driver-1', email: 'driver@example.com', role: 'driver' },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      mockRequest.headers = { authorization: `Bearer ${token}` };
      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect((mockRequest as any).user.role).toBe('driver');
      expect(nextFunction).toHaveBeenCalled();
    });

    it('should handle admin role', () => {
      const token = jwt.sign(
        { userId: 'admin-1', email: 'admin@example.com', role: 'admin' },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      mockRequest.headers = { authorization: `Bearer ${token}` };
      authMiddleware(mockRequest as Request, mockResponse as Response, nextFunction);

      expect((mockRequest as any).user.role).toBe('admin');
      expect(nextFunction).toHaveBeenCalled();
    });
  });
});
