# WebSocket JWT Authentication - Setup Guide

## Quick Start

Follow these steps to set up and test the WebSocket JWT authentication system.

---

## Prerequisites

- Node.js >= 16.x
- Redis server running
- Existing JWT secret configured

---

## Step 1: Install Dependencies

```bash
cd C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/backend/services/api-gateway

# Install testing dependency
npm install socket.io-client --save-dev

# Verify all dependencies are installed
npm install
```

---

## Step 2: Configure Environment Variables

Create or update `.env` file:

```env
# Server Configuration
PORT=3000
NODE_ENV=development

# JWT Configuration
JWT_SECRET=your-secret-key-here

# Redis Configuration
REDIS_URL=redis://localhost:6379

# CORS Origins
CORS_ORIGINS=http://localhost:3000,http://localhost:5173,http://localhost:5174,http://localhost:5175
```

---

## Step 3: Start Redis

### Option A: Using Docker
```bash
docker run -d -p 6379:6379 redis:latest
```

### Option B: Local Redis
```bash
redis-server
```

### Verify Redis is Running
```bash
redis-cli ping
# Should return: PONG
```

---

## Step 4: Build TypeScript

```bash
npm run build
```

If there are any TypeScript errors, they should appear here. The implementation includes proper type definitions.

---

## Step 5: Run Tests

```bash
# Run all tests
npm test

# Run socket auth tests specifically
npm test src/__tests__/socketAuth.test.ts

# Run with coverage
npm run test:coverage
```

Expected output: All 29 tests should pass.

---

## Step 6: Start the Server

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
npm start
```

Expected console output:
```
Redis connected for WebSocket validation
Redis ready
API Gateway running on port 3000
Environment: development
```

---

## Step 7: Test WebSocket Connection

### Using Browser Console

```javascript
// Load socket.io client (if not already loaded)
const script = document.createElement('script');
script.src = 'https://cdn.socket.io/4.7.2/socket.io.min.js';
document.head.appendChild(script);

// Wait for script to load, then connect
setTimeout(() => {
  const socket = io('http://localhost:3000', {
    auth: {
      token: 'YOUR_JWT_TOKEN_HERE'
    }
  });

  socket.on('connect', () => {
    console.log('Connected:', socket.id);
  });

  socket.on('connect_error', (error) => {
    console.error('Connection error:', error.message);
  });

  socket.on('disconnect', () => {
    console.log('Disconnected');
  });
}, 1000);
```

### Using Node.js Test Script

Create `test-client.js`:

```javascript
const io = require('socket.io-client');
const jwt = require('jsonwebtoken');

// Generate test token
const token = jwt.sign(
  {
    userId: 'test-user-123',
    email: 'test@example.com',
    role: 'driver'
  },
  'your-secret-key-here',
  { expiresIn: '1h' }
);

// Connect
const socket = io('http://localhost:3000', {
  auth: { token }
});

socket.on('connect', () => {
  console.log('✅ Connected:', socket.id);

  // Test join ride
  socket.emit('join:ride', 'ride-123');
});

socket.on('join:ride:success', (data) => {
  console.log('✅ Joined ride:', data.rideId);
});

socket.on('connect_error', (error) => {
  console.error('❌ Connection error:', error.message);
});

socket.on('error', (error) => {
  console.error('❌ Error:', error);
});

socket.on('disconnect', (reason) => {
  console.log('Disconnected:', reason);
});
```

Run it:
```bash
node test-client.js
```

---

## Step 8: Test Different Scenarios

### Test 1: Connection Without Token
```javascript
const socket = io('http://localhost:3000');
// Should fail with: "Authentication required"
```

### Test 2: Connection With Invalid Token
```javascript
const socket = io('http://localhost:3000', {
  auth: { token: 'invalid-token' }
});
// Should fail with: "Invalid token"
```

### Test 3: Driver Location Update
```javascript
// Assuming connected as driver
socket.emit('driver:location', {
  driverId: 'test-user-123',
  latitude: 40.7128,
  longitude: -74.0060
});

// Listen for location updates
socket.on('driver:test-user-123:location', (data) => {
  console.log('Location update:', data);
});
```

### Test 4: Unauthorized Driver Event
```javascript
// Connect as rider (not driver)
const riderToken = jwt.sign(
  { userId: 'rider-123', email: 'rider@test.com', role: 'rider' },
  'your-secret-key-here',
  { expiresIn: '1h' }
);

const socket = io('http://localhost:3000', {
  auth: { token: riderToken }
});

socket.on('connect', () => {
  socket.emit('driver:location', {
    driverId: 'rider-123',
    latitude: 40.7128,
    longitude: -74.0060
  });
});

socket.on('error', (error) => {
  console.log('Expected error:', error.message);
  // Should receive: "Unauthorized: Driver role required"
});
```

### Test 5: Rate Limiting
```javascript
// Spam events to trigger rate limit
socket.on('connect', () => {
  for (let i = 0; i < 150; i++) {
    socket.emit('join:ride', `ride-${i}`);
  }
});

socket.on('error', (error) => {
  console.log('Rate limit error:', error.message);
  // Should receive: "Too many requests. Please slow down."
});
```

---

## Step 9: Monitor Logs

Watch the server logs for security events:

```bash
# In the server terminal, you should see:
WebSocket authenticated: socketId=abc123, userId=test-user-123, role=driver
Client connected: abc123 (userId: test-user-123, role: driver)
Socket abc123 (user: test-user-123) joined ride:ride-123
```

For unauthorized attempts:
```bash
Unauthorized socket event: socketId=abc123, userId=test-user-123, role=rider, requiredRoles=driver
```

For rate limiting:
```bash
Event rate limit exceeded: socketId=abc123, event=join:ride (101 events in 60000ms)
```

---

## Step 10: Verify Session Validation (Optional)

To test Redis session validation:

### Create a session in Redis
```bash
redis-cli
> SET "session:test-user-123:session-abc" '{"userId":"test-user-123","sessionId":"session-abc"}' EX 3600
> EXIT
```

### Generate token with session
```javascript
const token = jwt.sign(
  {
    userId: 'test-user-123',
    email: 'test@example.com',
    role: 'driver',
    sessionId: 'session-abc'
  },
  'your-secret-key-here',
  { expiresIn: '1h' }
);

const socket = io('http://localhost:3000', {
  auth: { token }
});
// Should connect successfully

// Delete session
redis-cli DEL "session:test-user-123:session-abc"

// Try to reconnect with same token
// Should fail with: "Session expired or invalid"
```

---

## Troubleshooting

### Issue: "Redis Client Error"
**Solution:** Ensure Redis is running:
```bash
redis-cli ping
```

### Issue: "Invalid token" even with valid token
**Solution:** Check JWT_SECRET matches between services:
```bash
# In .env file
JWT_SECRET=same-secret-in-all-services
```

### Issue: Tests failing
**Solution:** Ensure socket.io-client is installed:
```bash
npm install socket.io-client --save-dev
```

### Issue: "Address already in use"
**Solution:** Port 3000 is already taken:
```bash
# Change PORT in .env
PORT=3001
```

### Issue: TypeScript errors
**Solution:** Rebuild the project:
```bash
npm run build
```

### Issue: Rate limiting too aggressive
**Solution:** Adjust limits in `src/index.ts`:
```typescript
// Lines 37-38
const connectionRateLimiter = new SocketRateLimiter(20, 60000); // 20 instead of 10
const eventRateLimiter = new SocketEventRateLimiter(200, 60000); // 200 instead of 100
```

---

## Health Check

Test the API Gateway health endpoint:

```bash
curl http://localhost:3000/health
```

Expected response:
```json
{
  "status": "healthy",
  "service": "api-gateway",
  "timestamp": "2025-12-02T21:40:00.000Z"
}
```

---

## Production Deployment Checklist

Before deploying to production:

- [ ] Set strong JWT_SECRET in environment
- [ ] Configure Redis with persistence
- [ ] Set up Redis cluster for HA
- [ ] Configure CORS_ORIGINS for production domains
- [ ] Enable HTTPS/TLS
- [ ] Set up monitoring and alerting
- [ ] Review and adjust rate limits
- [ ] Set up log aggregation
- [ ] Configure graceful shutdown in process manager
- [ ] Test failover scenarios
- [ ] Document emergency procedures

---

## Performance Tuning

### Redis Configuration
```bash
# In redis.conf
maxmemory 256mb
maxmemory-policy allkeys-lru
```

### Rate Limit Tuning
Based on your traffic patterns:
- **Low traffic**: 10 connections/min, 100 events/min
- **Medium traffic**: 50 connections/min, 500 events/min
- **High traffic**: 100 connections/min, 1000 events/min

### Socket.IO Tuning
In `src/index.ts`, add:
```typescript
const io = new SocketServer(server, {
  cors: {
    origin: config.corsOrigins,
    credentials: true,
  },
  pingTimeout: 60000,
  pingInterval: 25000,
  maxHttpBufferSize: 1e6,
  transports: ['websocket', 'polling']
});
```

---

## Monitoring

### Key Metrics to Track
1. **Connection Rate**: Connections per minute
2. **Authentication Failures**: Failed auth attempts
3. **Rate Limit Hits**: How often limits are reached
4. **Active Connections**: Current connected users
5. **Event Throughput**: Events processed per second
6. **Redis Performance**: Latency and memory usage

### Log Analysis
```bash
# Count authentication failures
grep "WebSocket connection with invalid token" logs/*.log | wc -l

# Count rate limit violations
grep "rate limit exceeded" logs/*.log | wc -l

# Count successful connections
grep "WebSocket authenticated" logs/*.log | wc -l
```

---

## Support

If you encounter issues:

1. Check server logs for error messages
2. Verify Redis is running and accessible
3. Confirm JWT_SECRET is correct
4. Test with provided test scripts
5. Review troubleshooting section above

---

## Summary

You now have a fully functional WebSocket JWT authentication system with:
- ✅ JWT token verification
- ✅ Redis session validation
- ✅ Connection rate limiting
- ✅ Event rate limiting
- ✅ Role-based authorization
- ✅ Ownership validation
- ✅ Comprehensive logging
- ✅ Graceful shutdown
- ✅ Full test coverage

**Status: Ready for Development/Testing**

For production deployment, complete the Production Deployment Checklist above.
