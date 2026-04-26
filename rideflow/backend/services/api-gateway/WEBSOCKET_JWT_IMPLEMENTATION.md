# WebSocket JWT Verification Implementation

## Overview
This document describes the WebSocket JWT verification implementation that needs to be added to the API Gateway.

## Required Changes to `/backend/services/api-gateway/src/index.ts`

### 1. Add Required Imports
Add these imports at the top of the file:
```typescript
import jwt from 'jsonwebtoken';
import { createClient } from 'redis';
```

### 2. Add Redis Client Setup (after server creation)
```typescript
// Redis client for session validation
const redisClient = createClient({ url: config.redis.url });
redisClient.on('error', (err) => logger.error('Redis Client Error', err));
redisClient.on('connect', () => logger.info('Redis connected for WebSocket validation'));

// Connect to Redis
(async () => {
  try {
    await redisClient.connect();
  } catch (error) {
    logger.error('Failed to connect to Redis:', error);
  }
})();
```

### 3. Add JWT Payload Interface
```typescript
interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  sessionId?: string;
}
```

### 4. Replace WebSocket Middleware (lines 112-119)
Replace the existing `io.use()` middleware with:

```typescript
io.use(async (socket, next) => {
  try {
    // Extract token from auth or query
    const token = socket.handshake.auth.token || socket.handshake.query.token;
    
    if (!token) {
      logger.warn('WebSocket connection attempt without token');
      return next(new Error('Authentication required'));
    }

    // Verify JWT token
    let decoded: JWTPayload;
    try {
      decoded = jwt.verify(token as string, config.jwtSecret) as JWTPayload;
    } catch (error) {
      logger.warn('WebSocket connection with invalid token:', error);
      return next(new Error('Invalid or expired token'));
    }

    // Validate session against Redis (if sessionId exists)
    if (decoded.sessionId) {
      try {
        const sessionKey = `session:${decoded.sessionId}`;
        const sessionData = await redisClient.get(sessionKey);
        
        if (!sessionData) {
          logger.warn(`WebSocket connection with expired session: ${decoded.sessionId}`);
          return next(new Error('Session expired'));
        }

        // Parse and validate session data
        const session = JSON.parse(sessionData);
        if (session.userId !== decoded.userId) {
          logger.warn(`Session userId mismatch for session: ${decoded.sessionId}`);
          return next(new Error('Invalid session'));
        }
      } catch (error) {
        logger.error('Error validating session from Redis:', error);
        // Continue anyway if Redis is down (graceful degradation)
      }
    }

    // Attach user data to socket
    socket.data.user = {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
    };

    logger.info(`WebSocket authenticated: userId=${decoded.userId}, role=${decoded.role}`);
    next();
  } catch (error) {
    logger.error('WebSocket authentication error:', error);
    next(new Error('Authentication failed'));
  }
});
```

### 5. Update Connection Handler
Update the connection handler to use authenticated user data:

```typescript
io.on('connection', (socket) => {
  const user = socket.data.user;
  logger.info(`Client connected: ${socket.id} (userId: ${user.userId})`);

  // Join ride room for real-time updates
  socket.on('join:ride', (rideId: string) => {
    socket.join(`ride:${rideId}`);
    logger.debug(`Socket ${socket.id} (user: ${user.userId}) joined ride:${rideId}`);
  });

  socket.on('leave:ride', (rideId: string) => {
    socket.leave(`ride:${rideId}`);
    logger.debug(`Socket ${socket.id} (user: ${user.userId}) left ride:${rideId}`);
  });

  // Driver location updates (drivers only)
  socket.on('driver:location', (data: { driverId: string; latitude: number; longitude: number }) => {
    if (user.role !== 'driver') {
      logger.warn(`Non-driver user ${user.userId} attempted to send location update`);
      return;
    }
    io.emit(`driver:${data.driverId}:location`, data);
  });

  // Driver online/offline status (drivers only)
  socket.on('driver:status', (data: { driverId: string; status: 'online' | 'offline' }) => {
    if (user.role !== 'driver') {
      logger.warn(`Non-driver user ${user.userId} attempted to update driver status`);
      return;
    }
    io.emit(`driver:${data.driverId}:status`, data);
  });

  // Ride status updates
  socket.on('ride:status', (data: { rideId: string; status: string }) => {
    io.to(`ride:${data.rideId}`).emit('ride:status:update', data);
  });

  socket.on('disconnect', () => {
    logger.info(`Client disconnected: ${socket.id} (userId: ${user.userId})`);
  });
});
```

### 6. Add Graceful Shutdown Handler
Add before the export statement:

```typescript
// Graceful shutdown
process.on('SIGTERM', async () => {
  logger.info('SIGTERM received, closing connections...');
  await redisClient.quit();
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});
```

## Security Benefits

1. **JWT Verification**: All WebSocket connections must have a valid JWT token
2. **Session Validation**: Tokens are validated against active sessions in Redis
3. **Role-Based Access**: Driver-specific events are restricted to users with driver role
4. **User Tracking**: All socket events are logged with userId for audit trail
5. **Graceful Degradation**: System continues if Redis is temporarily unavailable

## Testing

To test the WebSocket authentication:

1. Connect without token - should be rejected
2. Connect with invalid token - should be rejected
3. Connect with expired token - should be rejected  
4. Connect with valid token - should succeed
5. Try driver events as non-driver - should be rejected

## Installation

Ensure these dependencies are installed:
```bash
npm install jsonwebtoken redis
npm install --save-dev @types/jsonwebtoken
```
