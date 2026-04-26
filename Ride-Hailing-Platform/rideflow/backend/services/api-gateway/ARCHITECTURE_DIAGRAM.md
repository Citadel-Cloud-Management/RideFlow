# WebSocket Authentication Architecture

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                        RideFlow API Gateway                      │
│                      WebSocket Authentication                    │
└─────────────────────────────────────────────────────────────────┘

┌─────────────┐      ┌──────────────┐      ┌─────────────────┐
│   Client    │      │   Gateway    │      │   Services      │
│  (Browser/  │◄────►│  (Socket.IO) │◄────►│   (Backend)     │
│    App)     │      │              │      │                 │
└─────────────┘      └──────────────┘      └─────────────────┘
                            │
                            │ Validates
                            ▼
                     ┌──────────────┐
                     │    Redis     │
                     │  (Sessions)  │
                     └──────────────┘
```

---

## Authentication Flow

```
┌────────┐                                 ┌─────────────┐
│ Client │                                 │   Gateway   │
└────┬───┘                                 └──────┬──────┘
     │                                            │
     │  1. Connect with JWT token                │
     │───────────────────────────────────────────►│
     │                                            │
     │                                            │ 2. Check Connection
     │                                            │    Rate Limit
     │                                            │
     │                                            │ 3. Verify JWT
     │                                            │    Signature
     │                                            │
     │                                            │ 4. Validate Session
     │                                            │    in Redis
     │                                            │
     │                                            │ 5. Attach User Data
     │                                            │    to Socket
     │                                            │
     │                                            │ 6. Join User & Role
     │                                            │    Rooms
     │                                            │
     │  7. Connection Success                     │
     │◄───────────────────────────────────────────│
     │                                            │
```

---

## Event Authorization Flow

```
┌────────┐                                 ┌─────────────┐
│ Client │                                 │   Gateway   │
└────┬───┘                                 └──────┬──────┘
     │                                            │
     │  1. Emit Event (e.g., driver:location)    │
     │───────────────────────────────────────────►│
     │                                            │
     │                                            │ 2. Check Event
     │                                            │    Rate Limit
     │                                            │
     │                                            │ 3. Validate Role
     │                                            │    (requireRole)
     │                                            │
     │                                            │ 4. Validate Ownership
     │                                            │    (requireOwnership)
     │                                            │
     │                                            │ 5. Process Event
     │                                            │
     │                                            │ 6. Broadcast to
     │                                            │    Relevant Rooms
     │                                            │
     │  7. Event Response / Broadcast             │
     │◄───────────────────────────────────────────│
     │                                            │
```

---

## Component Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                        index.ts                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Express App + HTTP Server + Socket.IO Server           │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Redis Client                                           │  │
│  │  - Session validation                                  │  │
│  │  - Connection pooling                                  │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Rate Limiters                                          │  │
│  │  - connectionRateLimiter (10/min per IP)              │  │
│  │  - eventRateLimiter (100/min per socket)              │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Socket.IO Middleware Pipeline                          │  │
│  │  1. Connection Rate Limiter                            │  │
│  │  2. Authentication Middleware (socketAuth.ts)          │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Event Handlers                                         │  │
│  │  - join:ride                                           │  │
│  │  - leave:ride                                          │  │
│  │  - driver:location                                     │  │
│  │  - driver:status                                       │  │
│  │  - ride:status                                         │  │
│  │  - admin:broadcast                                     │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘

┌──────────────────────────────────────────────────────────────┐
│                   socketAuth.ts (Middleware)                  │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ createSocketAuthMiddleware()                           │  │
│  │  - JWT verification                                    │  │
│  │  - Redis session validation                            │  │
│  │  - User data attachment                                │  │
│  │  - Room joining                                        │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ SocketRateLimiter (Class)                              │  │
│  │  - Track connections per IP                            │  │
│  │  - Time window enforcement                             │  │
│  │  - Automatic cleanup                                   │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ SocketEventRateLimiter (Class)                         │  │
│  │  - Track events per socket                             │  │
│  │  - Per-event-type limiting                             │  │
│  │  - Automatic cleanup                                   │  │
│  └────────────────────────────────────────────────────────┘  │
│                                                               │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Authorization Helpers                                  │  │
│  │  - requireRole() - Role-based checks                   │  │
│  │  - requireOwnership() - Resource ownership checks      │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

---

## Socket Rooms Structure

```
┌─────────────────────────────────────────────────────────┐
│                   Socket.IO Rooms                        │
└─────────────────────────────────────────────────────────┘

User-Specific Rooms:
┌──────────────────┐
│ user:user123     │◄─── User's own events
│ user:user456     │◄─── Targeted messages
│ user:user789     │
└──────────────────┘

Role-Specific Rooms:
┌──────────────────┐
│ role:rider       │◄─── All riders
│ role:driver      │◄─── All drivers
│ role:admin       │◄─── All admins
└──────────────────┘

Ride-Specific Rooms:
┌──────────────────┐
│ ride:ride123     │◄─── Ride participants
│ ride:ride456     │◄─── Real-time updates
│ ride:ride789     │
└──────────────────┘
```

---

## Rate Limiting Logic

```
┌─────────────────────────────────────────────────────────┐
│           Connection Rate Limiter (Per IP)              │
└─────────────────────────────────────────────────────────┘

IP: 192.168.1.1
┌──────────────────────────────────────────────────┐
│ Window: 60 seconds                                │
│ Limit: 10 connections                             │
│                                                   │
│ Connections:                                      │
│ [1] [2] [3] [4] [5] [6] [7] [8] [9] [10]        │
│  ✓   ✓   ✓   ✓   ✓   ✓   ✓   ✓   ✓   ✓         │
│                                                   │
│ [11] ← BLOCKED (limit exceeded)                   │
│  ✗                                                │
│                                                   │
│ After 60 seconds: Reset counter                   │
└──────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│         Event Rate Limiter (Per Socket/Event)           │
└─────────────────────────────────────────────────────────┘

Socket: socket123, Event: join:ride
┌──────────────────────────────────────────────────┐
│ Window: 60 seconds                                │
│ Limit: 100 events                                 │
│                                                   │
│ Events: [1...98] [99] [100]                       │
│          ✓ ✓ ✓    ✓     ✓                        │
│                                                   │
│ [101] ← BLOCKED (limit exceeded)                  │
│  ✗                                                │
│                                                   │
│ Different event tracked separately:               │
│ leave:ride: [1] [2] [3] ... ✓                     │
└──────────────────────────────────────────────────┘
```

---

## Authorization Matrix

```
┌────────────────────────────────────────────────────────────┐
│                  Event Authorization Matrix                 │
└────────────────────────────────────────────────────────────┘

Event                   │ Rider │ Driver │ Admin │ Checks
────────────────────────┼───────┼────────┼───────┼─────────
join:ride               │   ✓   │   ✓    │   ✓   │ Auth only
leave:ride              │   ✓   │   ✓    │   ✓   │ Auth only
driver:location         │   ✗   │   ✓    │   ✗   │ Role + Owner
driver:status           │   ✗   │   ✓    │   ✗   │ Role + Owner
ride:status             │   ✓   │   ✓    │   ✓   │ Auth only
admin:broadcast         │   ✗   │   ✗    │   ✓   │ Role only

Legend:
✓ = Allowed
✗ = Denied
Auth = Authenticated user
Role = Specific role required
Owner = Must own the resource
```

---

## Error Handling Flow

```
┌────────────────────────────────────────────────────────┐
│                 Error Handling Chain                    │
└────────────────────────────────────────────────────────┘

Connection Attempt
      │
      ▼
┌──────────────────┐
│ No Token?        │─Yes─► Error: "Authentication required"
└──────┬───────────┘
       │ No
       ▼
┌──────────────────┐
│ Invalid Token?   │─Yes─► Error: "Invalid token"
└──────┬───────────┘
       │ No
       ▼
┌──────────────────┐
│ Expired Token?   │─Yes─► Error: "Token expired"
└──────┬───────────┘
       │ No
       ▼
┌──────────────────┐
│ Invalid Session? │─Yes─► Error: "Session expired or invalid"
└──────┬───────────┘
       │ No
       ▼
┌──────────────────┐
│ Rate Limited?    │─Yes─► Error: "Too many connection attempts"
└──────┬───────────┘
       │ No
       ▼
   ✓ Connected

Event Emission
      │
      ▼
┌──────────────────┐
│ Rate Limited?    │─Yes─► Error: "Too many requests"
└──────┬───────────┘
       │ No
       ▼
┌──────────────────┐
│ Wrong Role?      │─Yes─► Error: "Unauthorized: [Role] required"
└──────┬───────────┘
       │ No
       ▼
┌──────────────────┐
│ Not Owner?       │─Yes─► Error: "Unauthorized: Can only update own [resource]"
└──────┬───────────┘
       │ No
       ▼
   ✓ Event Processed
```

---

## Data Flow Example: Driver Location Update

```
1. Driver Client Emits Location
   ┌────────────────────┐
   │ driver:location    │
   │ {                  │
   │   driverId: "d123" │
   │   lat: 40.7128     │
   │   lng: -74.0060    │
   │ }                  │
   └──────────┬─────────┘
              │
              ▼
2. Gateway Receives Event
   ┌──────────────────────────┐
   │ Event Rate Limiter       │
   │ Check: ✓ Under limit     │
   └──────────┬───────────────┘
              │
              ▼
3. Authorization Check
   ┌──────────────────────────┐
   │ requireRole(['driver'])  │
   │ Check: ✓ User is driver  │
   └──────────┬───────────────┘
              │
              ▼
4. Ownership Check
   ┌──────────────────────────┐
   │ requireOwnership(d123)   │
   │ Check: ✓ User is d123    │
   └──────────┬───────────────┘
              │
              ▼
5. Broadcast to All Clients
   ┌────────────────────────────┐
   │ io.emit()                  │
   │ driver:d123:location       │
   │ {                          │
   │   driverId: "d123"         │
   │   lat: 40.7128             │
   │   lng: -74.0060            │
   │   timestamp: "2025-12-02"  │
   │ }                          │
   └────────────────────────────┘
              │
              ▼
6. Riders Receive Update
   ┌─────────────────┐
   │ Rider 1: ✓      │
   │ Rider 2: ✓      │
   │ Rider 3: ✓      │
   └─────────────────┘
```

---

## Testing Architecture

```
┌────────────────────────────────────────────────────────────┐
│              socketAuth.test.ts (Test Suite)               │
└────────────────────────────────────────────────────────────┘

Unit Tests:
┌────────────────────────────────┐
│ JWT Token Verification         │
│  - No token                     │
│  - Invalid token                │
│  - Expired token                │
│  - Valid token                  │
└────────────────────────────────┘

┌────────────────────────────────┐
│ Redis Session Validation        │
│  - Invalid session              │
│  - Valid session                │
│  - Session mismatch             │
└────────────────────────────────┘

┌────────────────────────────────┐
│ Connection Rate Limiter         │
│  - Within limit                 │
│  - Exceeds limit                │
│  - Window reset                 │
│  - Multiple IPs                 │
└────────────────────────────────┘

┌────────────────────────────────┐
│ Event Rate Limiter              │
│  - Within limit                 │
│  - Exceeds limit                │
│  - Multiple events              │
│  - Window reset                 │
└────────────────────────────────┘

┌────────────────────────────────┐
│ Authorization Helpers           │
│  - Role checks                  │
│  - Ownership checks             │
│  - Missing data                 │
└────────────────────────────────┘

Integration Tests:
┌────────────────────────────────┐
│ Full Authentication Flow        │
│  - End-to-end connection        │
│  - Event processing             │
│  - Rate limiting                │
└────────────────────────────────┘

Total: 29 Test Cases
```

---

## File Structure

```
C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/backend/services/api-gateway/

├── src/
│   ├── index.ts                          ← Main server (MODIFIED)
│   ├── middleware/
│   │   ├── auth.ts                       ← HTTP auth middleware
│   │   ├── rateLimit.ts                  ← HTTP rate limiting
│   │   └── socketAuth.ts                 ← Socket auth middleware (NEW)
│   ├── __tests__/
│   │   ├── socketAuth.test.ts            ← Socket auth tests (NEW)
│   │   └── ...
│   └── ...
│
├── WEBSOCKET_JWT_IMPLEMENTATION.md       ← Original guide
├── WEBSOCKET_JWT_IMPLEMENTATION_COMPLETE.md  ← Complete docs (NEW)
├── IMPLEMENTATION_SUMMARY.md             ← Summary (NEW)
├── SETUP_GUIDE.md                        ← Setup instructions (NEW)
└── ARCHITECTURE_DIAGRAM.md               ← This file (NEW)
```

---

## Deployment Topology

```
Production Environment:

┌─────────────────────────────────────────────────────┐
│                    Load Balancer                     │
│                 (nginx/HAProxy)                      │
└──────────────────────┬──────────────────────────────┘
                       │
        ┌──────────────┼──────────────┐
        │              │              │
        ▼              ▼              ▼
┌──────────────┐ ┌──────────────┐ ┌──────────────┐
│  Gateway 1   │ │  Gateway 2   │ │  Gateway 3   │
│ (Socket.IO)  │ │ (Socket.IO)  │ │ (Socket.IO)  │
└──────┬───────┘ └──────┬───────┘ └──────┬───────┘
       │                │                │
       └────────────────┼────────────────┘
                        │
                        ▼
              ┌──────────────────┐
              │  Redis Cluster   │
              │  (Sentinel/      │
              │   Cluster Mode)  │
              └──────────────────┘
                        │
                        │
                        ▼
              ┌──────────────────┐
              │  Backend         │
              │  Services        │
              └──────────────────┘
```

---

## Security Layers

```
┌─────────────────────────────────────────────────────┐
│                  Security Stack                      │
└─────────────────────────────────────────────────────┘

Layer 1: Network Security
├── HTTPS/TLS encryption
├── Firewall rules
└── DDoS protection

Layer 2: Connection Security
├── Rate limiting per IP
├── Connection validation
└── Origin validation (CORS)

Layer 3: Authentication
├── JWT token verification
├── Token expiration checks
└── Session validation (Redis)

Layer 4: Authorization
├── Role-based access control
├── Resource ownership validation
└── Event-level permissions

Layer 5: Application Security
├── Event rate limiting
├── Input validation
└── Error sanitization

Layer 6: Monitoring
├── Authentication logs
├── Authorization failures
├── Rate limit violations
└── Anomaly detection
```

---

## Summary

This architecture provides:
- **Multi-layered security**: Authentication + Authorization + Rate Limiting
- **Scalability**: Stateless design with Redis for sessions
- **Reliability**: Graceful degradation and error handling
- **Observability**: Comprehensive logging and monitoring
- **Testability**: Full test coverage with unit and integration tests
- **Maintainability**: Clean separation of concerns and modular design

All components work together to create a secure, scalable, and maintainable WebSocket authentication system for the RideFlow platform.
