# WebSocket JWT Authentication Implementation - Complete

## Overview
This document describes the complete WebSocket JWT authentication implementation that has been added to the RideFlow API Gateway.

## Implementation Summary

### 1. Socket Authentication Middleware (`src/middleware/socketAuth.ts`)

The middleware provides:
- JWT token verification
- Redis session validation
- Automatic room joining (user-specific and role-specific)
- Connection rate limiting per IP
- Event rate limiting per socket
- Role-based authorization helpers
- Ownership validation helpers

**Key Features:**
- Graceful degradation when Redis is unavailable
- Comprehensive error handling with specific error messages
- TypeScript type definitions for Socket.IO extensions
- Detailed logging for security auditing

### 2. Updated Main Server (`src/index.ts`)

The main server file has been updated with:
- Redis client initialization for session validation
- Connection rate limiter (10 connections per IP per minute)
- Event rate limiter (100 events per socket per minute)
- Full authentication middleware integration
- Role-based event handlers with authorization checks
- Ownership validation for driver-specific events
- Graceful shutdown handling (SIGTERM and SIGINT)

**Socket Events Implemented:**
1. `join:ride` - Join a ride room for real-time updates
2. `leave:ride` - Leave a ride room
3. `driver:location` - Driver location updates (drivers only, with ownership check)
4. `driver:status` - Driver online/offline status (drivers only, with ownership check)
5. `ride:status` - Ride status updates (authenticated users)
6. `admin:broadcast` - Admin broadcast to all or specific roles (admins only)

### 3. Comprehensive Test Suite (`src/__tests__/socketAuth.test.ts`)

The test suite covers:
- JWT token verification (valid, invalid, expired tokens)
- Redis session validation
- Token extraction from multiple sources (auth, query, headers)
- Connection rate limiting
- Event rate limiting
- Room joining functionality
- Authorization helpers (role and ownership checks)
- Integration tests with full flow

## Installation

Install required dependencies if not already present:

```bash
cd C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/backend/services/api-gateway
npm install socket.io-client --save-dev
```

## Configuration

Ensure these environment variables are set in your `.env` file:

```env
JWT_SECRET=your-secret-key
REDIS_URL=redis://localhost:6379
```

## Security Features

### 1. JWT Verification
- Validates token signature using configured JWT secret
- Checks token expiration
- Rejects malformed tokens

### 2. Session Validation
- Validates active sessions against Redis
- Checks session userId matches token userId
- Handles Redis connection failures gracefully

### 3. Rate Limiting
- **Connection Rate Limiting**: Prevents DDoS attacks by limiting connections per IP
- **Event Rate Limiting**: Prevents abuse by limiting events per socket

### 4. Authorization
- **Role-Based**: Restricts events to specific roles (driver, rider, admin)
- **Ownership**: Ensures users can only update their own resources

### 5. Room Isolation
- Users automatically join user-specific rooms (`user:userId`)
- Users automatically join role-specific rooms (`role:roleName`)
- Ride-specific rooms for targeted updates

## Usage Examples

### Client Connection

```javascript
import { io } from 'socket.io-client';

// Connect with JWT token
const socket = io('http://localhost:3000', {
  auth: {
    token: 'your-jwt-token-here'
  }
});

// Handle connection events
socket.on('connect', () => {
  console.log('Connected to server');
});

socket.on('connect_error', (error) => {
  console.error('Connection error:', error.message);
});
```

### Driver Location Updates

```javascript
// Driver emits location update
socket.emit('driver:location', {
  driverId: 'driver123',
  latitude: 40.7128,
  longitude: -74.0060
});

// Listen for location updates
socket.on('driver:driver123:location', (data) => {
  console.log('Driver location:', data);
});
```

### Join Ride Room

```javascript
// Join ride room to receive updates
socket.emit('join:ride', 'ride123');

socket.on('join:ride:success', (data) => {
  console.log('Joined ride:', data.rideId);
});

// Listen for ride status updates
socket.on('ride:status:update', (data) => {
  console.log('Ride status:', data);
});
```

### Admin Broadcast

```javascript
// Admin broadcasts to all drivers
socket.emit('admin:broadcast', {
  message: 'System maintenance in 30 minutes',
  targetRole: 'driver'
});

// Users listen for admin messages
socket.on('admin:message', (data) => {
  console.log('Admin message:', data.message);
});
```

## Testing

Run the test suite:

```bash
npm test src/__tests__/socketAuth.test.ts
```

Run with coverage:

```bash
npm run test:coverage
```

## Rate Limit Configuration

You can adjust rate limits in `src/index.ts`:

```typescript
// Connection rate limiter
const connectionRateLimiter = new SocketRateLimiter(
  10,    // Max connections per IP
  60000  // Time window in milliseconds (1 minute)
);

// Event rate limiter
const eventRateLimiter = new SocketEventRateLimiter(
  100,   // Max events per socket
  60000  // Time window in milliseconds (1 minute)
);
```

## Error Handling

The implementation provides specific error messages:

| Error Message | Cause | Solution |
|--------------|-------|----------|
| `Authentication required` | No token provided | Include token in auth or query |
| `Invalid token` | Token signature invalid | Check JWT secret and token format |
| `Token expired` | Token past expiration | Get new token from auth service |
| `Session expired or invalid` | Session not in Redis | Re-authenticate to create new session |
| `Unauthorized: Driver role required` | Wrong role for event | Check user role permissions |
| `Unauthorized: Can only update own location` | Ownership check failed | Use correct userId in request |
| `Too many connection attempts` | Rate limit exceeded | Wait before reconnecting |
| `Too many requests. Please slow down.` | Event rate limit exceeded | Reduce event frequency |

## Logging

All authentication events are logged with structured information:

```typescript
// Successful authentication
logger.info(`WebSocket authenticated: socketId=${socket.id}, userId=${userId}, role=${role}`);

// Authorization failure
logger.warn(`Unauthorized socket event: socketId=${socket.id}, userId=${userId}, role=${role}, requiredRoles=${allowedRoles}`);

// Rate limit exceeded
logger.warn(`Event rate limit exceeded: socketId=${socketId}, event=${eventName}`);
```

## Graceful Shutdown

The server handles graceful shutdown on SIGTERM and SIGINT:

1. Closes Redis connection
2. Closes Socket.IO server
3. Closes HTTP server
4. Exits process

This ensures:
- No orphaned connections
- Proper cleanup of resources
- Clean service restart in production

## Best Practices

1. **Always use HTTPS in production** to protect tokens in transit
2. **Keep JWT_SECRET secure** and rotate regularly
3. **Monitor rate limit violations** for potential abuse
4. **Review authorization logs** for unauthorized access attempts
5. **Set appropriate token expiration** based on security requirements
6. **Use session validation** for enhanced security
7. **Implement reconnection logic** in clients for network interruptions

## Next Steps

Consider these enhancements:

1. **Redis Cluster**: For high availability and scalability
2. **Metrics**: Add Prometheus metrics for monitoring
3. **Adaptive Rate Limiting**: Adjust limits based on user behavior
4. **IP Allowlisting**: For trusted internal services
5. **Geographic Validation**: Validate location updates are reasonable
6. **Message Encryption**: For sensitive real-time data
7. **Presence System**: Track online/offline user status

## Files Created/Modified

### Created:
- `src/middleware/socketAuth.ts` - Socket authentication middleware
- `src/__tests__/socketAuth.test.ts` - Comprehensive test suite
- `WEBSOCKET_JWT_IMPLEMENTATION_COMPLETE.md` - This documentation

### Modified:
- `src/index.ts` - Integrated authentication and event handlers

## Verification Checklist

- [x] JWT token verification implemented
- [x] Redis session validation implemented
- [x] Connection rate limiting implemented
- [x] Event rate limiting implemented
- [x] Role-based authorization implemented
- [x] Ownership validation implemented
- [x] Automatic room joining implemented
- [x] Error handling with specific messages
- [x] Graceful shutdown handling
- [x] Comprehensive logging
- [x] TypeScript type definitions
- [x] Test suite created
- [x] Documentation completed

## Support

For questions or issues:
1. Check logs for detailed error messages
2. Verify Redis connection is working
3. Confirm JWT_SECRET matches auth service
4. Review rate limit settings
5. Check client-side token handling

## License

Part of the RideFlow project.
