import { createServer } from 'http';
import { Server as SocketServer, Socket as ServerSocket } from 'socket.io';
import { io as Client, Socket as ClientSocket } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import Redis from 'ioredis';
import {
  createSocketAuthMiddleware,
  SocketRateLimiter,
  SocketEventRateLimiter,
  requireRole,
  requireOwnership
} from '../middleware/socketAuth';

describe('Socket Authentication Middleware', () => {
  let io: SocketServer;
  let serverSocket: ServerSocket;
  let clientSocket: ClientSocket;
  let httpServer: any;
  let redisClient: Redis;
  const JWT_SECRET = 'test-secret-key';
  const TEST_PORT = 3100;

  beforeAll((done) => {
    // Create Redis client
    redisClient = new Redis();
    done();
  });

  afterAll(async () => {
    await redisClient.quit();
  });

  beforeEach((done) => {
    httpServer = createServer();
    io = new SocketServer(httpServer);
    httpServer.listen(TEST_PORT, () => {
      done();
    });
  });

  afterEach(() => {
    io.close();
    if (clientSocket) {
      clientSocket.close();
    }
    httpServer.close();
  });

  describe('JWT Token Verification', () => {
    it('should reject connection without token', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      clientSocket = Client(`http://localhost:${TEST_PORT}`);

      clientSocket.on('connect_error', (error: Error) => {
        expect(error.message).toBe('Authentication required');
        done();
      });
    });

    it('should reject connection with invalid token', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      clientSocket = Client(`http://localhost:${TEST_PORT}`, {
        auth: { token: 'invalid-token' }
      });

      clientSocket.on('connect_error', (error: Error) => {
        expect(error.message).toBe('Invalid token');
        done();
      });
    });

    it('should reject connection with expired token', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const expiredToken = jwt.sign(
        { userId: 'user123', email: 'test@test.com', role: 'rider' },
        JWT_SECRET,
        { expiresIn: '-1h' }
      );

      clientSocket = Client(`http://localhost:${TEST_PORT}`, {
        auth: { token: expiredToken }
      });

      clientSocket.on('connect_error', (error: Error) => {
        expect(error.message).toBe('Token expired');
        done();
      });
    });

    it('should accept connection with valid token', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const validToken = jwt.sign(
        { userId: 'user123', email: 'test@test.com', role: 'rider' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      io.on('connection', (socket) => {
        expect(socket.data.user.userId).toBe('user123');
        expect(socket.data.user.email).toBe('test@test.com');
        expect(socket.data.user.role).toBe('rider');
        done();
      });

      clientSocket = Client(`http://localhost:${TEST_PORT}`, {
        auth: { token: validToken }
      });
    });

    it('should accept token from query parameter', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const validToken = jwt.sign(
        { userId: 'user456', email: 'test2@test.com', role: 'driver' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      io.on('connection', (socket) => {
        expect(socket.data.user.userId).toBe('user456');
        expect(socket.data.user.role).toBe('driver');
        done();
      });

      clientSocket = Client(`http://localhost:${TEST_PORT}`, {
        query: { token: validToken }
      });
    });
  });

  describe('Redis Session Validation', () => {
    it('should reject connection with invalid session', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const tokenWithSession = jwt.sign(
        { userId: 'user123', email: 'test@test.com', role: 'rider', sessionId: 'invalid-session' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      clientSocket = Client(`http://localhost:${TEST_PORT}`, {
        auth: { token: tokenWithSession }
      });

      clientSocket.on('connect_error', (error: Error) => {
        expect(error.message).toBe('Session expired or invalid');
        done();
      });
    });

    it('should accept connection with valid session', async () => {
      const sessionId = 'valid-session-123';
      const userId = 'user123';

      // Create session in Redis
      await redisClient.set(
        `session:${userId}:${sessionId}`,
        JSON.stringify({ userId, sessionId }),
        'EX',
        3600
      );

      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const tokenWithSession = jwt.sign(
        { userId, email: 'test@test.com', role: 'rider', sessionId },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      return new Promise<void>((resolve) => {
        io.on('connection', (socket) => {
          expect(socket.data.user.userId).toBe(userId);
          expect(socket.data.user.sessionId).toBe(sessionId);
          redisClient.del(`session:${userId}:${sessionId}`);
          resolve();
        });

        clientSocket = Client(`http://localhost:${TEST_PORT}`, {
          auth: { token: tokenWithSession }
        });
      });
    });

    it('should reject session with userId mismatch', async () => {
      const sessionId = 'session-123';
      const userId = 'user123';
      const differentUserId = 'user456';

      // Create session with different userId
      await redisClient.set(
        `session:${userId}:${sessionId}`,
        JSON.stringify({ userId: differentUserId, sessionId }),
        'EX',
        3600
      );

      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const tokenWithSession = jwt.sign(
        { userId, email: 'test@test.com', role: 'rider', sessionId },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      return new Promise<void>((resolve) => {
        clientSocket = Client(`http://localhost:${TEST_PORT}`, {
          auth: { token: tokenWithSession }
        });

        clientSocket.on('connect_error', (error: Error) => {
          expect(error.message).toBe('Invalid session');
          redisClient.del(`session:${userId}:${sessionId}`);
          resolve();
        });
      });
    });
  });

  describe('Room Joining', () => {
    it('should join user-specific room on connection', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const validToken = jwt.sign(
        { userId: 'user123', email: 'test@test.com', role: 'rider' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      io.on('connection', (socket) => {
        const rooms = Array.from(socket.rooms);
        expect(rooms).toContain('user:user123');
        done();
      });

      clientSocket = Client(`http://localhost:${TEST_PORT}`, {
        auth: { token: validToken }
      });
    });

    it('should join role-specific room on connection', (done) => {
      io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

      const validToken = jwt.sign(
        { userId: 'driver123', email: 'driver@test.com', role: 'driver' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      io.on('connection', (socket) => {
        const rooms = Array.from(socket.rooms);
        expect(rooms).toContain('role:driver');
        done();
      });

      clientSocket = Client(`http://localhost:${TEST_PORT}`, {
        auth: { token: validToken }
      });
    });
  });
});

describe('Socket Rate Limiter', () => {
  describe('Connection Rate Limiter', () => {
    it('should allow connections within limit', () => {
      const limiter = new SocketRateLimiter(5, 60000);
      const ip = '192.168.1.1';

      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(false);
    });

    it('should block connections exceeding limit', () => {
      const limiter = new SocketRateLimiter(3, 60000);
      const ip = '192.168.1.2';

      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(true); // Should be blocked
      expect(limiter.check(ip)).toBe(true); // Still blocked
    });

    it('should reset limit after time window', (done) => {
      const limiter = new SocketRateLimiter(2, 100); // 100ms window
      const ip = '192.168.1.3';

      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(false);
      expect(limiter.check(ip)).toBe(true); // Blocked

      setTimeout(() => {
        expect(limiter.check(ip)).toBe(false); // Should be allowed after window
        done();
      }, 150);
    });

    it('should track different IPs separately', () => {
      const limiter = new SocketRateLimiter(2, 60000);

      expect(limiter.check('192.168.1.1')).toBe(false);
      expect(limiter.check('192.168.1.2')).toBe(false);
      expect(limiter.check('192.168.1.1')).toBe(false);
      expect(limiter.check('192.168.1.2')).toBe(false);
      expect(limiter.check('192.168.1.1')).toBe(true); // IP 1 blocked
      expect(limiter.check('192.168.1.2')).toBe(true); // IP 2 blocked
    });

    it('should provide statistics', () => {
      const limiter = new SocketRateLimiter(5, 60000);

      limiter.check('192.168.1.1');
      limiter.check('192.168.1.1');
      limiter.check('192.168.1.2');

      const stats = limiter.getStats();
      expect(stats.totalIPs).toBe(2);
      expect(stats.connections.get('192.168.1.1')).toBe(2);
      expect(stats.connections.get('192.168.1.2')).toBe(1);
    });
  });

  describe('Event Rate Limiter', () => {
    it('should allow events within limit', () => {
      const limiter = new SocketEventRateLimiter(5, 60000);
      const socketId = 'socket123';
      const eventName = 'test:event';

      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(false);
    });

    it('should block events exceeding limit', () => {
      const limiter = new SocketEventRateLimiter(3, 60000);
      const socketId = 'socket456';
      const eventName = 'test:event';

      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(true); // Blocked
    });

    it('should track different events separately', () => {
      const limiter = new SocketEventRateLimiter(2, 60000);
      const socketId = 'socket789';

      expect(limiter.check(socketId, 'event:a')).toBe(false);
      expect(limiter.check(socketId, 'event:b')).toBe(false);
      expect(limiter.check(socketId, 'event:a')).toBe(false);
      expect(limiter.check(socketId, 'event:b')).toBe(false);
      expect(limiter.check(socketId, 'event:a')).toBe(true); // Event A blocked
      expect(limiter.check(socketId, 'event:b')).toBe(true); // Event B blocked
    });

    it('should reset limit after time window', (done) => {
      const limiter = new SocketEventRateLimiter(2, 100); // 100ms window
      const socketId = 'socket999';
      const eventName = 'test:event';

      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(false);
      expect(limiter.check(socketId, eventName)).toBe(true); // Blocked

      setTimeout(() => {
        expect(limiter.check(socketId, eventName)).toBe(false); // Should be allowed
        done();
      }, 150);
    });
  });
});

describe('Authorization Helpers', () => {
  let mockSocket: any;

  beforeEach(() => {
    mockSocket = {
      id: 'test-socket-123',
      data: {
        user: {
          userId: 'user123',
          role: 'driver',
          email: 'driver@test.com'
        }
      }
    };
  });

  describe('requireRole', () => {
    it('should allow access for matching role', () => {
      const result = requireRole(mockSocket, ['driver']);
      expect(result).toBe(true);
    });

    it('should allow access for one of multiple allowed roles', () => {
      const result = requireRole(mockSocket, ['admin', 'driver', 'rider']);
      expect(result).toBe(true);
    });

    it('should deny access for non-matching role', () => {
      const result = requireRole(mockSocket, ['admin']);
      expect(result).toBe(false);
    });

    it('should deny access when user has no role', () => {
      mockSocket.data.user.role = undefined;
      const result = requireRole(mockSocket, ['driver']);
      expect(result).toBe(false);
    });

    it('should deny access when user data is missing', () => {
      mockSocket.data.user = undefined;
      const result = requireRole(mockSocket, ['driver']);
      expect(result).toBe(false);
    });
  });

  describe('requireOwnership', () => {
    it('should allow access for matching userId', () => {
      const result = requireOwnership(mockSocket, 'user123');
      expect(result).toBe(true);
    });

    it('should deny access for non-matching userId', () => {
      const result = requireOwnership(mockSocket, 'user456');
      expect(result).toBe(false);
    });

    it('should deny access when userId is missing', () => {
      mockSocket.data.user.userId = undefined;
      const result = requireOwnership(mockSocket, 'user123');
      expect(result).toBe(false);
    });
  });
});

describe('Integration Tests', () => {
  let io: SocketServer;
  let httpServer: any;
  let redisClient: Redis;
  const JWT_SECRET = 'test-secret-key';
  const TEST_PORT = 3101;

  beforeAll(() => {
    redisClient = new Redis();
  });

  afterAll(async () => {
    await redisClient.quit();
  });

  beforeEach((done) => {
    httpServer = createServer();
    io = new SocketServer(httpServer);
    httpServer.listen(TEST_PORT, () => {
      done();
    });
  });

  afterEach(() => {
    io.close();
    httpServer.close();
  });

  it('should handle complete authentication flow with rate limiting', (done) => {
    const connectionLimiter = new SocketRateLimiter(5, 60000);
    const eventLimiter = new SocketEventRateLimiter(10, 60000);

    io.use((socket, next) => {
      if (connectionLimiter.check(socket.handshake.address)) {
        return next(new Error('Rate limited'));
      }
      next();
    });

    io.use(createSocketAuthMiddleware(redisClient, JWT_SECRET));

    io.on('connection', (socket) => {
      expect(socket.data.user.userId).toBe('user123');

      socket.on('test:event', (data) => {
        if (eventLimiter.check(socket.id, 'test:event')) {
          socket.emit('error', { message: 'Rate limited' });
          return;
        }
        socket.emit('test:response', { success: true });
      });
    });

    const validToken = jwt.sign(
      { userId: 'user123', email: 'test@test.com', role: 'rider' },
      JWT_SECRET,
      { expiresIn: '1h' }
    );

    const client = Client(`http://localhost:${TEST_PORT}`, {
      auth: { token: validToken }
    });

    client.on('connect', () => {
      client.emit('test:event', { data: 'test' });
    });

    client.on('test:response', (response: any) => {
      expect(response.success).toBe(true);
      client.close();
      done();
    });
  });
});
