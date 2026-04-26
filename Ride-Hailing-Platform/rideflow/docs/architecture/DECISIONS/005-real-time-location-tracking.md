# ADR 005: Real-time Location Tracking

## Status

Accepted

## Date

2024-01-15

## Context

RideFlow requires real-time location tracking for:
- Showing driver location to riders during rides
- Matching drivers to ride requests based on proximity
- ETA calculations and route optimization
- Safety monitoring and emergency response
- Analytics and operational insights

Key requirements:
- Sub-second latency for location updates
- Scale to 100,000+ concurrent active rides
- Efficient geospatial queries (find nearby drivers)
- Location history for ride routes
- Battery-efficient mobile implementation
- Reliable delivery of location updates

Options considered:
1. **Polling**: Clients poll server periodically
2. **Long Polling**: Server holds connection until update
3. **WebSocket**: Persistent bidirectional connection
4. **Server-Sent Events (SSE)**: Server push over HTTP
5. **WebSocket with Managed Service**: Azure SignalR

## Decision

We chose **WebSocket with Azure SignalR** for real-time communication combined with:
- **Redis Geospatial** for driver location indexing
- **MongoDB** for location history storage
- **Kafka** for location event streaming

### Architecture

```mermaid
graph TB
    subgraph "Mobile Apps"
        DA[Driver App]
        RA[Rider App]
    end

    subgraph "Real-time Layer"
        SR[Azure SignalR]
        WS[WebSocket Handler]
    end

    subgraph "Processing Layer"
        RS[Ride Service]
        MS[Matching Service]
        SS[Safety Service]
    end

    subgraph "Storage Layer"
        RD[(Redis GeoSet)]
        MG[(MongoDB)]
        KF[Kafka]
    end

    DA -->|Location Updates| SR
    SR --> WS
    WS --> RS
    RS --> RD
    RS --> MG
    RS --> KF
    KF --> MS & SS
    SR -->|Broadcast| RA
```

### Location Update Flow

```mermaid
sequenceDiagram
    participant DA as Driver App
    participant SR as SignalR
    participant RS as Ride Service
    participant RD as Redis
    participant MG as MongoDB
    participant KF as Kafka
    participant RA as Rider App

    loop Every 3-5 seconds (active ride)
        DA->>SR: location.update {lat, lng, heading, speed}
        SR->>RS: Forward location
        RS->>RD: GEOADD driver:locations
        RS->>MG: Insert location point
        RS->>KF: Publish location.updated
        RS->>SR: Broadcast to ride room
        SR->>RA: location.updated {lat, lng, eta}
    end
```

## Rationale

### Why WebSocket over Polling?

| Aspect | Polling | WebSocket |
|--------|---------|-----------|
| Latency | Seconds (poll interval) | Milliseconds |
| Server Load | High (constant requests) | Low (persistent connection) |
| Battery | High (frequent wake-ups) | Moderate (kept alive) |
| Bandwidth | High (HTTP overhead) | Low (minimal headers) |

### Why Azure SignalR?

1. **Managed Service**
   - No WebSocket server management
   - Auto-scaling included
   - 99.95% SLA

2. **Scale**
   - Millions of concurrent connections
   - Distributed across regions
   - No sticky sessions needed

3. **Features**
   - Connection groups (per-ride rooms)
   - Message broadcasting
   - Fallback to long-polling

4. **Integration**
   - Native Azure ecosystem
   - Easy Kubernetes integration
   - Built-in authentication

### Why Redis for Live Locations?

```
GEOADD driver:locations {lng} {lat} {driverId}
GEORADIUS driver:locations {lng} {lat} {radius} km
```

Benefits:
- Sub-millisecond geospatial queries
- Memory-resident for speed
- Built-in distance calculations
- Sorted set for radius search

### Why MongoDB for History?

- Optimized for time-series data
- Native geospatial indexing
- Efficient range queries
- Flexible schema for route metadata

## Consequences

### Positive

- **Real-time UX**: Instant location updates to riders
- **Scalability**: Handle 100K+ concurrent rides
- **Reliability**: Managed service with SLA
- **Efficiency**: Minimal bandwidth and battery usage
- **Flexibility**: Easy to add new real-time features

### Negative

- **Cost**: SignalR pricing per unit
- **Complexity**: Managing connection lifecycle
- **Vendor Lock-in**: Azure SignalR specific
- **Offline Handling**: Need queue for reconnection

### Mitigations

| Issue | Mitigation |
|-------|------------|
| Cost | Optimize connection usage, disconnect idle |
| Complexity | Abstract in Ride Service |
| Lock-in | Standard WebSocket fallback possible |
| Offline | Local queue, sync on reconnect |

## Implementation Details

### Mobile Location Strategy

```typescript
// Adaptive location frequency
interface LocationConfig {
  activeRide: {
    interval: 3000,        // 3 seconds
    accuracy: 'high',
    distanceFilter: 10     // meters
  },
  driverOnline: {
    interval: 10000,       // 10 seconds
    accuracy: 'balanced',
    distanceFilter: 50
  },
  background: {
    interval: 60000,       // 1 minute
    accuracy: 'low',
    distanceFilter: 200
  }
}
```

### Location Message Format

```typescript
interface LocationUpdate {
  driverId: string;
  rideId?: string;
  timestamp: number;
  location: {
    latitude: number;
    longitude: number;
    accuracy: number;
    heading?: number;
    speed?: number;
    altitude?: number;
  };
  metadata: {
    batteryLevel: number;
    networkType: string;
    appVersion: string;
  };
}
```

### Redis Geospatial Operations

**Update Driver Location**
```redis
GEOADD driver:locations:economy 3.3792 6.5244 driver_123
EXPIRE driver:locations:economy 300
```

**Find Nearby Drivers**
```redis
GEORADIUS driver:locations:economy 3.3792 6.5244 5 km
  WITHCOORD WITHDIST ASC COUNT 10
```

### MongoDB Schema

```javascript
// ride_locations collection
{
  rideId: ObjectId,
  driverId: ObjectId,
  timestamp: ISODate,
  location: {
    type: "Point",
    coordinates: [lng, lat]
  },
  heading: Number,
  speed: Number,
  accuracy: Number
}

// Indexes
db.ride_locations.createIndex({ rideId: 1, timestamp: 1 })
db.ride_locations.createIndex({ location: "2dsphere" })
```

### SignalR Hub Groups

```
Groups:
- ride:{rideId}          // Rider + Driver in active ride
- driver:{driverId}      // Driver's personal channel
- zone:{zoneId}          // Drivers in geographic zone
- admin:monitoring       // Admin real-time dashboard
```

### Connection Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Connecting
    Connecting --> Connected: Success
    Connecting --> Reconnecting: Failure
    Connected --> Disconnected: Network loss
    Disconnected --> Reconnecting: Auto-retry
    Reconnecting --> Connected: Success
    Reconnecting --> Disconnected: Max retries
    Connected --> [*]: User logout
```

### Battery Optimization

| State | Strategy |
|-------|----------|
| App Foreground | Full accuracy, 3s interval |
| App Background | Reduced accuracy, 30s interval |
| Screen Off | Significant location changes only |
| Low Battery | Minimal updates, rely on rider polling |

## Monitoring

### Key Metrics

| Metric | Normal | Alert |
|--------|--------|-------|
| WebSocket connections | - | > 90% capacity |
| Message latency P99 | < 500ms | > 1s |
| Location update frequency | 3-5s | > 30s gap |
| Redis memory usage | < 80% | > 90% |
| MongoDB write latency | < 50ms | > 200ms |

### Dashboards

- Active connections by region
- Location updates per second
- End-to-end latency histogram
- Connection error rates
- Kafka consumer lag

## Security Considerations

1. **Authentication**
   - JWT required for WebSocket connection
   - Token validated on connect and periodic revalidation

2. **Authorization**
   - Riders only receive their ride's location
   - Drivers broadcast only to assigned rides

3. **Privacy**
   - Location data encrypted in transit
   - History retained for 30 days only
   - Rider location never stored

## Failure Handling

### Connection Loss

1. Local queue stores updates
2. Exponential backoff reconnection
3. Sync queued updates on reconnect
4. Fallback to REST if extended failure

### Redis Failure

1. Matching uses cached driver list
2. Degraded to last known positions
3. Recovery from MongoDB on Redis restart

## References

- [Azure SignalR Documentation](https://docs.microsoft.com/azure/azure-signalr/)
- [Redis Geospatial](https://redis.io/docs/data-types/geospatial/)
- [MongoDB Geospatial Queries](https://docs.mongodb.com/manual/geospatial-queries/)

## Related ADRs

- [ADR 001: Microservices Architecture](./001-microservices-architecture.md)
- [ADR 003: Event-Driven Communication](./003-event-driven-communication.md)
