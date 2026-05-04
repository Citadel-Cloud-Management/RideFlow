# 🔧 Technical Implementation

## RideFlow Platform Implementation Guide

**Version 1.0 | November 2025**

---

## Table of Contents

1. [Microservices Architecture](#1-microservices-architecture)
2. [API Design](#2-api-design)
3. [Database Schemas](#3-database-schemas)
4. [Real-Time System](#4-real-time-system)
5. [Dispatch Engine](#5-dispatch-engine)
6. [Payment Integration](#6-payment-integration)
7. [AI/ML Implementation](#7-aiml-implementation)
8. [Security Implementation](#8-security-implementation)
9. [Event-Driven Architecture](#9-event-driven-architecture)
10. [Multi-Tenant SaaS](#10-multi-tenant-saas)

---

## 1. Microservices Architecture

### Service Boundaries

Each service follows Domain-Driven Design principles with clear bounded contexts:

```
┌─────────────────────────────────────────────────────────────────┐
│                    SERVICE DOMAIN MAP                            │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │
│  │   Identity  │    │   Rider     │    │   Driver    │        │
│  │   Context   │    │   Context   │    │   Context   │        │
│  │             │    │             │    │             │        │
│  │ • Auth      │    │ • Profiles  │    │ • Profiles  │        │
│  │ • Sessions  │    │ • Addresses │    │ • Documents │        │
│  │ • MFA       │    │ • Payments  │    │ • Vehicles  │        │
│  └─────────────┘    └─────────────┘    └─────────────┘        │
│                                                                 │
│  ┌─────────────┐    ┌─────────────┐    ┌─────────────┐        │
│  │    Trip     │    │  Dispatch   │    │   Pricing   │        │
│  │   Context   │    │   Context   │    │   Context   │        │
│  │             │    │             │    │             │        │
│  │ • Booking   │    │ • Matching  │    │ • Fares     │        │
│  │ • Lifecycle │    │ • Assignment│    │ • Surge     │        │
│  │ • History   │    │ • Routing   │    │ • Promos    │        │
│  └─────────────┘    └─────────────┘    └─────────────┘        │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Service Template (Node.js/TypeScript)

```typescript
// src/index.ts - Service Entry Point
import express from 'express';
import { createServer } from 'http';
import { connectDatabase } from './infrastructure/database';
import { createKafkaConsumer } from './infrastructure/kafka';
import { routes } from './api/routes';
import { errorHandler } from './middleware/errorHandler';
import { requestLogger } from './middleware/requestLogger';
import { healthCheck } from './api/health';

const app = express();
const server = createServer(app);

// Middleware
app.use(express.json());
app.use(requestLogger);

// Routes
app.use('/api/v1', routes);
app.use('/health', healthCheck);

// Error handling
app.use(errorHandler);

// Startup
async function bootstrap() {
  await connectDatabase();
  await createKafkaConsumer();
  
  server.listen(process.env.PORT || 3000, () => {
    console.log(`Service running on port ${process.env.PORT}`);
  });
}

bootstrap().catch(console.error);
```

### Service-to-Service Communication

```typescript
// gRPC Client Example
import * as grpc from '@grpc/grpc-js';
import { UserServiceClient } from './generated/user_pb_grpc';

const client = new UserServiceClient(
  process.env.USER_SERVICE_URL,
  grpc.credentials.createSsl()
);

export async function getUser(userId: string): Promise<User> {
  return new Promise((resolve, reject) => {
    client.getUser({ userId }, (err, response) => {
      if (err) reject(err);
      else resolve(response);
    });
  });
}
```

---

## 2. API Design

### RESTful API Structure

```yaml
# OpenAPI 3.0 Specification
openapi: 3.0.3
info:
  title: RideFlow API
  version: 1.0.0
  
servers:
  - url: https://api.rideflow.io/v1
  
paths:
  /rides:
    post:
      summary: Request a new ride
      operationId: createRide
      tags: [Rides]
      security:
        - BearerAuth: []
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/RideRequest'
      responses:
        '201':
          description: Ride created successfully
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Ride'
        '400':
          $ref: '#/components/responses/BadRequest'
        '401':
          $ref: '#/components/responses/Unauthorized'

components:
  schemas:
    RideRequest:
      type: object
      required:
        - pickupLocation
        - dropoffLocation
        - vehicleType
      properties:
        pickupLocation:
          $ref: '#/components/schemas/Location'
        dropoffLocation:
          $ref: '#/components/schemas/Location'
        vehicleType:
          type: string
          enum: [economy, comfort, premium, xl, wav]
        scheduledTime:
          type: string
          format: date-time
        paymentMethodId:
          type: string
          
    Location:
      type: object
      required:
        - latitude
        - longitude
      properties:
        latitude:
          type: number
          minimum: -90
          maximum: 90
        longitude:
          type: number
          minimum: -180
          maximum: 180
        address:
          type: string
        placeId:
          type: string
          
    Ride:
      type: object
      properties:
        id:
          type: string
          format: uuid
        status:
          type: string
          enum: [pending, matched, arriving, in_progress, completed, cancelled]
        driver:
          $ref: '#/components/schemas/DriverInfo'
        vehicle:
          $ref: '#/components/schemas/VehicleInfo'
        fare:
          $ref: '#/components/schemas/FareEstimate'
        eta:
          type: integer
          description: ETA in seconds

  securitySchemes:
    BearerAuth:
      type: http
      scheme: bearer
      bearerFormat: JWT
```

### API Versioning Strategy

```
URL Path Versioning:
  /api/v1/rides
  /api/v2/rides

Header Versioning (alternative):
  Accept: application/vnd.rideflow.v1+json
```

### Rate Limiting Configuration

```typescript
// Rate limiting middleware
import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redisClient } from './redis';

export const apiLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: 'rl:',
  }),
  windowMs: 60 * 1000, // 1 minute
  max: 100, // 100 requests per minute
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    res.status(429).json({
      error: 'Too many requests',
      retryAfter: res.getHeader('Retry-After'),
    });
  },
});

// Stricter limit for auth endpoints
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // 5 attempts
});
```

---

## 3. Database Schemas

### PostgreSQL - Core Tables

```sql
-- Users Table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE,
    phone VARCHAR(20) UNIQUE,
    phone_verified BOOLEAN DEFAULT FALSE,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    profile_photo_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    deleted_at TIMESTAMPTZ
);

CREATE INDEX idx_users_email ON users(email) WHERE deleted_at IS NULL;
CREATE INDEX idx_users_phone ON users(phone) WHERE deleted_at IS NULL;

-- Drivers Table
CREATE TABLE drivers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    license_number VARCHAR(50),
    license_expiry DATE,
    license_verified BOOLEAN DEFAULT FALSE,
    background_check_status VARCHAR(20) DEFAULT 'pending',
    background_check_date DATE,
    rating DECIMAL(3,2) DEFAULT 5.00,
    total_trips INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'offline',
    current_location GEOGRAPHY(POINT, 4326),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_drivers_status ON drivers(status);
CREATE INDEX idx_drivers_location ON drivers USING GIST(current_location);

-- Trips Table (partitioned by date)
CREATE TABLE trips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rider_id UUID REFERENCES users(id),
    driver_id UUID REFERENCES drivers(id),
    status VARCHAR(20) DEFAULT 'pending',
    vehicle_type VARCHAR(20),
    pickup_location GEOGRAPHY(POINT, 4326),
    pickup_address TEXT,
    dropoff_location GEOGRAPHY(POINT, 4326),
    dropoff_address TEXT,
    scheduled_at TIMESTAMPTZ,
    matched_at TIMESTAMPTZ,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT,
    distance_meters INTEGER,
    duration_seconds INTEGER,
    fare_amount DECIMAL(10,2),
    surge_multiplier DECIMAL(3,2) DEFAULT 1.00,
    payment_method_id UUID,
    payment_status VARCHAR(20),
    rider_rating INTEGER CHECK (rider_rating BETWEEN 1 AND 5),
    driver_rating INTEGER CHECK (driver_rating BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ DEFAULT NOW()
) PARTITION BY RANGE (created_at);

-- Create monthly partitions
CREATE TABLE trips_2025_11 PARTITION OF trips
    FOR VALUES FROM ('2025-11-01') TO ('2025-12-01');
CREATE TABLE trips_2025_12 PARTITION OF trips
    FOR VALUES FROM ('2025-12-01') TO ('2026-01-01');

-- Indexes on partitioned table
CREATE INDEX idx_trips_rider ON trips(rider_id, created_at DESC);
CREATE INDEX idx_trips_driver ON trips(driver_id, created_at DESC);
CREATE INDEX idx_trips_status ON trips(status) WHERE status IN ('pending', 'matched', 'in_progress');

-- Payments Table
CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID REFERENCES trips(id),
    user_id UUID REFERENCES users(id),
    amount DECIMAL(10,2),
    currency VARCHAR(3) DEFAULT 'USD',
    status VARCHAR(20),
    payment_method VARCHAR(20),
    stripe_payment_intent_id VARCHAR(255),
    stripe_charge_id VARCHAR(255),
    refund_amount DECIMAL(10,2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payments_trip ON payments(trip_id);
CREATE INDEX idx_payments_user ON payments(user_id, created_at DESC);
```

### MongoDB - Geospatial Schema

```javascript
// Driver Locations Collection
{
  driverId: ObjectId,
  location: {
    type: "Point",
    coordinates: [longitude, latitude]
  },
  heading: Number,        // 0-360 degrees
  speed: Number,          // km/h
  accuracy: Number,       // meters
  vehicleType: String,
  status: String,         // "available", "busy", "offline"
  lastUpdated: ISODate,
  metadata: {
    batteryLevel: Number,
    appVersion: String
  }
}

// Create 2dsphere index
db.driverLocations.createIndex({ location: "2dsphere" });
db.driverLocations.createIndex({ status: 1, vehicleType: 1 });
db.driverLocations.createIndex({ lastUpdated: 1 }, { expireAfterSeconds: 300 });

// Trip Routes Collection (for history/analytics)
{
  tripId: ObjectId,
  route: {
    type: "LineString",
    coordinates: [[lng1, lat1], [lng2, lat2], ...]
  },
  waypoints: [
    {
      location: { type: "Point", coordinates: [lng, lat] },
      timestamp: ISODate,
      event: String  // "pickup", "dropoff", "stop"
    }
  ],
  totalDistance: Number,
  totalDuration: Number,
  createdAt: ISODate
}
```

### Redis Data Structures

```redis
# Session Management
SET session:{userId}:{sessionId} {jwt_token} EX 86400

# Rate Limiting
INCR ratelimit:{userId}:{endpoint}:{minute}
EXPIRE ratelimit:{userId}:{endpoint}:{minute} 60

# Real-time Driver Locations (Geo)
GEOADD drivers:available {longitude} {latitude} {driverId}
GEORADIUS drivers:available {lng} {lat} 5 km WITHCOORD WITHDIST

# Surge Pricing Cache
HSET surge:{zoneId} multiplier 1.5 updated_at {timestamp}
EXPIRE surge:{zoneId} 300

# Trip Status (Pub/Sub)
PUBLISH trip:{tripId} '{"status": "driver_arrived", "timestamp": 1700000000}'

# Driver Availability
SADD drivers:online:{vehicleType} {driverId}
SREM drivers:online:{vehicleType} {driverId}
```

---

## 4. Real-Time System

### WebSocket Implementation

```typescript
// Socket.IO Server Setup
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';

const pubClient = new Redis(process.env.REDIS_URL);
const subClient = pubClient.duplicate();

const io = new Server(server, {
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(','),
    methods: ['GET', 'POST'],
  },
  adapter: createAdapter(pubClient, subClient),
});

// Authentication middleware
io.use(async (socket, next) => {
  const token = socket.handshake.auth.token;
  try {
    const user = await verifyToken(token);
    socket.data.user = user;
    next();
  } catch (err) {
    next(new Error('Authentication failed'));
  }
});

// Rider namespace
const riderNamespace = io.of('/rider');
riderNamespace.on('connection', (socket) => {
  const userId = socket.data.user.id;
  
  // Join user's personal room
  socket.join(`user:${userId}`);
  
  // Subscribe to trip updates
  socket.on('subscribe:trip', (tripId: string) => {
    socket.join(`trip:${tripId}`);
  });
  
  // Handle location sharing
  socket.on('share:location', async (data) => {
    await updateRiderLocation(userId, data);
  });
});

// Driver namespace
const driverNamespace = io.of('/driver');
driverNamespace.on('connection', (socket) => {
  const driverId = socket.data.user.id;
  
  // Location updates (high frequency)
  socket.on('location:update', async (data) => {
    await updateDriverLocation(driverId, data);
    
    // Broadcast to active trip riders
    const activeTrip = await getActiveTrip(driverId);
    if (activeTrip) {
      riderNamespace.to(`trip:${activeTrip.id}`).emit('driver:location', {
        tripId: activeTrip.id,
        location: data.location,
        eta: data.eta,
      });
    }
  });
  
  // Status changes
  socket.on('status:change', async (status: string) => {
    await updateDriverStatus(driverId, status);
  });
});

// Emit trip updates
export function emitTripUpdate(tripId: string, event: string, data: any) {
  riderNamespace.to(`trip:${tripId}`).emit(event, data);
  driverNamespace.to(`trip:${tripId}`).emit(event, data);
}
```

### Location Update Protocol

```typescript
// Location update message format
interface LocationUpdate {
  latitude: number;
  longitude: number;
  accuracy: number;      // meters
  heading: number;       // 0-360 degrees
  speed: number;         // m/s
  timestamp: number;     // Unix timestamp
  batteryLevel?: number; // 0-100
}

// Server-side location processing
async function updateDriverLocation(
  driverId: string, 
  location: LocationUpdate
): Promise<void> {
  // Validate coordinates
  if (!isValidLocation(location)) {
    throw new Error('Invalid location data');
  }
  
  // Detect GPS spoofing
  const lastLocation = await getLastLocation(driverId);
  if (lastLocation && isLocationSpoofed(lastLocation, location)) {
    await flagSuspiciousActivity(driverId, 'gps_spoofing');
    return;
  }
  
  // Update MongoDB geospatial
  await driverLocationsCollection.updateOne(
    { driverId },
    {
      $set: {
        location: {
          type: 'Point',
          coordinates: [location.longitude, location.latitude],
        },
        heading: location.heading,
        speed: location.speed,
        lastUpdated: new Date(),
      },
    },
    { upsert: true }
  );
  
  // Update Redis geo index
  await redis.geoAdd('drivers:available', {
    longitude: location.longitude,
    latitude: location.latitude,
    member: driverId,
  });
}
```

---

## 5. Dispatch Engine

### Matching Algorithm

```go
// dispatch/matcher.go
package dispatch

import (
    "context"
    "sort"
    "time"
)

type MatchRequest struct {
    RiderID      string
    Pickup       Location
    Dropoff      Location
    VehicleType  string
    ScheduledAt  *time.Time
}

type DriverScore struct {
    DriverID   string
    Distance   float64
    ETA        time.Duration
    Rating     float64
    Score      float64
}

type Matcher struct {
    driverRepo   DriverRepository
    routeService RouteService
    mlScorer     MLScorer
}

func (m *Matcher) FindBestDriver(ctx context.Context, req MatchRequest) (*DriverScore, error) {
    // Step 1: Find nearby available drivers (radius search)
    nearbyDrivers, err := m.driverRepo.FindNearby(ctx, FindNearbyParams{
        Location:    req.Pickup,
        RadiusKm:    5.0,
        VehicleType: req.VehicleType,
        Status:      "available",
        Limit:       20,
    })
    if err != nil {
        return nil, err
    }
    
    if len(nearbyDrivers) == 0 {
        return nil, ErrNoDriversAvailable
    }
    
    // Step 2: Calculate ETA for each driver
    var scores []DriverScore
    for _, driver := range nearbyDrivers {
        eta, distance, err := m.routeService.CalculateETA(ctx, driver.Location, req.Pickup)
        if err != nil {
            continue
        }
        
        scores = append(scores, DriverScore{
            DriverID: driver.ID,
            Distance: distance,
            ETA:      eta,
            Rating:   driver.Rating,
        })
    }
    
    // Step 3: Apply ML scoring model
    for i := range scores {
        scores[i].Score = m.calculateScore(scores[i], req)
    }
    
    // Step 4: Sort by score (descending)
    sort.Slice(scores, func(i, j int) bool {
        return scores[i].Score > scores[j].Score
    })
    
    return &scores[0], nil
}

func (m *Matcher) calculateScore(driver DriverScore, req MatchRequest) float64 {
    // Scoring weights
    const (
        etaWeight     = 0.40
        ratingWeight  = 0.30
        distWeight    = 0.20
        historyWeight = 0.10
    )
    
    // Normalize ETA (0-1, lower is better)
    etaScore := 1.0 - min(driver.ETA.Minutes()/15.0, 1.0)
    
    // Normalize rating (0-1)
    ratingScore := driver.Rating / 5.0
    
    // Normalize distance (0-1, closer is better)
    distScore := 1.0 - min(driver.Distance/5.0, 1.0)
    
    // ML-based history score (rider-driver affinity)
    historyScore := m.mlScorer.GetAffinityScore(req.RiderID, driver.DriverID)
    
    return etaWeight*etaScore + 
           ratingWeight*ratingScore + 
           distWeight*distScore + 
           historyWeight*historyScore
}
```

### Dispatch State Machine

```go
// dispatch/state_machine.go
type TripState string

const (
    StatePending     TripState = "pending"
    StateMatching    TripState = "matching"
    StateMatched     TripState = "matched"
    StateDriverEnRoute TripState = "driver_en_route"
    StateArrived     TripState = "arrived"
    StateInProgress  TripState = "in_progress"
    StateCompleted   TripState = "completed"
    StateCancelled   TripState = "cancelled"
)

type TripEvent string

const (
    EventRequestRide    TripEvent = "request_ride"
    EventDriverAssigned TripEvent = "driver_assigned"
    EventDriverArrived  TripEvent = "driver_arrived"
    EventStartTrip      TripEvent = "start_trip"
    EventEndTrip        TripEvent = "end_trip"
    EventCancel         TripEvent = "cancel"
    EventTimeout        TripEvent = "timeout"
)

var transitions = map[TripState]map[TripEvent]TripState{
    StatePending: {
        EventRequestRide: StateMatching,
        EventCancel:      StateCancelled,
    },
    StateMatching: {
        EventDriverAssigned: StateMatched,
        EventTimeout:        StateCancelled,
        EventCancel:         StateCancelled,
    },
    StateMatched: {
        EventDriverArrived: StateArrived,
        EventCancel:        StateCancelled,
    },
    StateArrived: {
        EventStartTrip: StateInProgress,
        EventCancel:    StateCancelled,
    },
    StateInProgress: {
        EventEndTrip: StateCompleted,
    },
}

func (sm *TripStateMachine) Transition(event TripEvent) error {
    validTransitions, ok := transitions[sm.CurrentState]
    if !ok {
        return ErrInvalidState
    }
    
    nextState, ok := validTransitions[event]
    if !ok {
        return ErrInvalidTransition
    }
    
    // Execute transition
    sm.CurrentState = nextState
    sm.publishEvent(event, nextState)
    
    return nil
}
```

---

## 6. Payment Integration

### Stripe Integration

```typescript
// payment/stripe.service.ts
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: '2023-10-16',
});

export class StripePaymentService {
  
  // Create customer for new users
  async createCustomer(user: User): Promise<string> {
    const customer = await stripe.customers.create({
      email: user.email,
      phone: user.phone,
      metadata: {
        userId: user.id,
      },
    });
    return customer.id;
  }
  
  // Create payment intent for ride
  async createPaymentIntent(params: {
    amount: number;
    currency: string;
    customerId: string;
    paymentMethodId: string;
    tripId: string;
  }): Promise<Stripe.PaymentIntent> {
    return stripe.paymentIntents.create({
      amount: Math.round(params.amount * 100), // Convert to cents
      currency: params.currency,
      customer: params.customerId,
      payment_method: params.paymentMethodId,
      confirm: true,
      automatic_payment_methods: {
        enabled: true,
        allow_redirects: 'never',
      },
      metadata: {
        tripId: params.tripId,
      },
    });
  }
  
  // Process driver payout
  async createPayout(params: {
    driverId: string;
    amount: number;
    currency: string;
    connectedAccountId: string;
  }): Promise<Stripe.Transfer> {
    return stripe.transfers.create({
      amount: Math.round(params.amount * 100),
      currency: params.currency,
      destination: params.connectedAccountId,
      metadata: {
        driverId: params.driverId,
      },
    });
  }
  
  // Handle webhook events
  async handleWebhook(payload: Buffer, signature: string): Promise<void> {
    const event = stripe.webhooks.constructEvent(
      payload,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );
    
    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handlePaymentSuccess(event.data.object);
        break;
      case 'payment_intent.payment_failed':
        await this.handlePaymentFailure(event.data.object);
        break;
      case 'transfer.created':
        await this.handleTransferCreated(event.data.object);
        break;
    }
  }
}
```

### Fare Calculation

```typescript
// pricing/fare.calculator.ts
interface FareComponents {
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  surgeFare: number;
  bookingFee: number;
  toll: number;
  total: number;
}

interface FareConfig {
  baseFare: number;
  perKmRate: number;
  perMinuteRate: number;
  bookingFee: number;
  minimumFare: number;
  surgeCap: number;
}

const fareConfigs: Record<string, FareConfig> = {
  economy: {
    baseFare: 2.50,
    perKmRate: 1.20,
    perMinuteRate: 0.25,
    bookingFee: 1.50,
    minimumFare: 7.00,
    surgeCap: 3.0,
  },
  comfort: {
    baseFare: 4.00,
    perKmRate: 1.80,
    perMinuteRate: 0.35,
    bookingFee: 2.00,
    minimumFare: 10.00,
    surgeCap: 2.5,
  },
  premium: {
    baseFare: 7.00,
    perKmRate: 2.50,
    perMinuteRate: 0.50,
    bookingFee: 2.50,
    minimumFare: 15.00,
    surgeCap: 2.0,
  },
};

export function calculateFare(params: {
  vehicleType: string;
  distanceKm: number;
  durationMinutes: number;
  surgeMultiplier: number;
  tollAmount: number;
}): FareComponents {
  const config = fareConfigs[params.vehicleType];
  
  // Cap surge multiplier
  const surge = Math.min(params.surgeMultiplier, config.surgeCap);
  
  // Calculate components
  const baseFare = config.baseFare;
  const distanceFare = params.distanceKm * config.perKmRate;
  const timeFare = params.durationMinutes * config.perMinuteRate;
  const surgeFare = (baseFare + distanceFare + timeFare) * (surge - 1);
  const bookingFee = config.bookingFee;
  const toll = params.tollAmount;
  
  // Calculate total with minimum fare
  const subtotal = baseFare + distanceFare + timeFare + surgeFare;
  const total = Math.max(subtotal, config.minimumFare) + bookingFee + toll;
  
  return {
    baseFare,
    distanceFare,
    timeFare,
    surgeFare,
    bookingFee,
    toll,
    total: Math.round(total * 100) / 100,
  };
}
```

---

## 7. AI/ML Implementation

### Demand Forecasting Model

```python
# ml/demand_forecasting.py
import pandas as pd
import numpy as np
from tensorflow.keras.models import Sequential
from tensorflow.keras.layers import LSTM, Dense, Dropout
from sklearn.preprocessing import MinMaxScaler

class DemandForecaster:
    def __init__(self):
        self.model = None
        self.scaler = MinMaxScaler()
        self.sequence_length = 24  # 24 hours of history
        
    def build_model(self, input_shape):
        model = Sequential([
            LSTM(64, return_sequences=True, input_shape=input_shape),
            Dropout(0.2),
            LSTM(32, return_sequences=False),
            Dropout(0.2),
            Dense(16, activation='relu'),
            Dense(1)
        ])
        model.compile(optimizer='adam', loss='mse', metrics=['mae'])
        return model
    
    def prepare_features(self, df: pd.DataFrame) -> np.ndarray:
        """Prepare time-series features for prediction."""
        features = []
        
        # Temporal features
        features.append(df['hour'].values)
        features.append(df['day_of_week'].values)
        features.append(df['is_weekend'].values)
        features.append(df['is_holiday'].values)
        
        # Historical demand
        features.append(df['demand'].values)
        features.append(df['demand_lag_1h'].values)
        features.append(df['demand_lag_24h'].values)
        features.append(df['demand_rolling_mean_4h'].values)
        
        # Weather features
        features.append(df['temperature'].values)
        features.append(df['precipitation'].values)
        
        # Event features
        features.append(df['nearby_events'].values)
        
        return np.column_stack(features)
    
    def train(self, historical_data: pd.DataFrame):
        features = self.prepare_features(historical_data)
        scaled_features = self.scaler.fit_transform(features)
        
        X, y = self._create_sequences(scaled_features)
        
        self.model = self.build_model((X.shape[1], X.shape[2]))
        self.model.fit(X, y, epochs=50, batch_size=32, validation_split=0.2)
    
    def predict(self, zone_id: str, hours_ahead: int = 4) -> list:
        """Predict demand for next N hours."""
        recent_data = self._get_recent_data(zone_id)
        features = self.prepare_features(recent_data)
        scaled = self.scaler.transform(features)
        
        predictions = []
        current_sequence = scaled[-self.sequence_length:]
        
        for _ in range(hours_ahead):
            pred = self.model.predict(current_sequence.reshape(1, -1, features.shape[1]))
            predictions.append(self.scaler.inverse_transform(pred)[0][0])
            # Slide window
            current_sequence = np.roll(current_sequence, -1, axis=0)
            current_sequence[-1] = pred
        
        return predictions
```

### Fraud Detection

```python
# ml/fraud_detection.py
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.preprocessing import StandardScaler
import numpy as np

class FraudDetector:
    def __init__(self):
        self.anomaly_detector = IsolationForest(contamination=0.01, random_state=42)
        self.classifier = RandomForestClassifier(n_estimators=100, random_state=42)
        self.scaler = StandardScaler()
        
    def extract_features(self, trip_data: dict) -> np.ndarray:
        """Extract features for fraud detection."""
        return np.array([
            trip_data['distance_km'],
            trip_data['duration_minutes'],
            trip_data['fare_amount'],
            trip_data['speed_avg_kmh'],
            trip_data['route_deviation_percent'],
            trip_data['stops_count'],
            trip_data['driver_rating'],
            trip_data['rider_trip_count'],
            trip_data['time_of_day_hour'],
            trip_data['is_surge_pricing'],
            trip_data['payment_method_risk_score'],
            trip_data['device_change_count_30d'],
        ])
    
    def detect_gps_spoofing(self, location_history: list) -> bool:
        """Detect GPS spoofing based on location patterns."""
        if len(location_history) < 2:
            return False
            
        for i in range(1, len(location_history)):
            prev = location_history[i-1]
            curr = location_history[i]
            
            # Calculate speed
            distance = self._haversine(prev, curr)
            time_diff = (curr['timestamp'] - prev['timestamp']).total_seconds()
            
            if time_diff > 0:
                speed_kmh = (distance / time_diff) * 3600
                
                # Flag impossible speeds (> 200 km/h for ground transport)
                if speed_kmh > 200:
                    return True
                    
                # Flag teleportation (> 100m jump in < 1 second)
                if distance > 0.1 and time_diff < 1:
                    return True
        
        return False
    
    def score_trip(self, trip_data: dict) -> float:
        """Return fraud probability score (0-1)."""
        features = self.extract_features(trip_data)
        scaled = self.scaler.transform(features.reshape(1, -1))
        
        # Anomaly score
        anomaly_score = -self.anomaly_detector.decision_function(scaled)[0]
        
        # Classification probability
        fraud_prob = self.classifier.predict_proba(scaled)[0][1]
        
        # Combined score
        return 0.4 * anomaly_score + 0.6 * fraud_prob
```

---

## 8. Security Implementation

### JWT Authentication

```typescript
// auth/jwt.service.ts
import jwt from 'jsonwebtoken';
import { Redis } from 'ioredis';

interface TokenPayload {
  userId: string;
  sessionId: string;
  role: string;
  deviceId: string;
}

export class JWTService {
  private redis: Redis;
  
  constructor(redis: Redis) {
    this.redis = redis;
  }
  
  async generateTokens(payload: TokenPayload): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const accessToken = jwt.sign(
      payload,
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '15m' }
    );
    
    const refreshToken = jwt.sign(
      { ...payload, type: 'refresh' },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: '7d' }
    );
    
    // Store session in Redis
    await this.redis.setex(
      `session:${payload.userId}:${payload.sessionId}`,
      7 * 24 * 60 * 60, // 7 days
      JSON.stringify({
        deviceId: payload.deviceId,
        createdAt: Date.now(),
      })
    );
    
    return { accessToken, refreshToken };
  }
  
  async verifyAccessToken(token: string): Promise<TokenPayload> {
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET) as TokenPayload;
    
    // Verify session still exists
    const session = await this.redis.get(`session:${payload.userId}:${payload.sessionId}`);
    if (!session) {
      throw new Error('Session expired or revoked');
    }
    
    return payload;
  }
  
  async revokeSession(userId: string, sessionId: string): Promise<void> {
    await this.redis.del(`session:${userId}:${sessionId}`);
  }
  
  async revokeAllSessions(userId: string): Promise<void> {
    const keys = await this.redis.keys(`session:${userId}:*`);
    if (keys.length > 0) {
      await this.redis.del(...keys);
    }
  }
}
```

### Input Validation

```typescript
// validation/schemas.ts
import { z } from 'zod';

export const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  address: z.string().max(500).optional(),
  placeId: z.string().max(100).optional(),
});

export const rideRequestSchema = z.object({
  pickupLocation: locationSchema,
  dropoffLocation: locationSchema,
  vehicleType: z.enum(['economy', 'comfort', 'premium', 'xl', 'wav']),
  scheduledAt: z.string().datetime().optional(),
  paymentMethodId: z.string().uuid(),
  stops: z.array(locationSchema).max(3).optional(),
  pooling: z.boolean().optional(),
  notes: z.string().max(500).optional(),
});

export const validateRequest = <T>(schema: z.Schema<T>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        return res.status(400).json({
          error: 'Validation failed',
          details: error.errors,
        });
      }
      next(error);
    }
  };
};
```

---

## 9. Event-Driven Architecture

### Kafka Event Definitions

```typescript
// events/definitions.ts
export interface TripEvent {
  eventId: string;
  eventType: TripEventType;
  tripId: string;
  timestamp: string;
  payload: Record<string, any>;
  metadata: {
    version: string;
    source: string;
    correlationId: string;
  };
}

export enum TripEventType {
  TRIP_REQUESTED = 'trip.requested',
  DRIVER_MATCHED = 'trip.driver_matched',
  DRIVER_ARRIVED = 'trip.driver_arrived',
  TRIP_STARTED = 'trip.started',
  TRIP_COMPLETED = 'trip.completed',
  TRIP_CANCELLED = 'trip.cancelled',
  PAYMENT_PROCESSED = 'trip.payment_processed',
  RATING_SUBMITTED = 'trip.rating_submitted',
}

// Kafka producer
import { Kafka, Producer } from 'kafkajs';

const kafka = new Kafka({
  clientId: 'rideflow',
  brokers: process.env.KAFKA_BROKERS.split(','),
});

const producer = kafka.producer();

export async function publishEvent(topic: string, event: TripEvent): Promise<void> {
  await producer.send({
    topic,
    messages: [{
      key: event.tripId,
      value: JSON.stringify(event),
      headers: {
        'event-type': event.eventType,
        'correlation-id': event.metadata.correlationId,
      },
    }],
  });
}
```

### Event Consumer

```typescript
// events/consumer.ts
import { Kafka, EachMessagePayload } from 'kafkajs';

const consumer = kafka.consumer({ groupId: 'trip-processor' });

async function processMessage(payload: EachMessagePayload): Promise<void> {
  const event: TripEvent = JSON.parse(payload.message.value.toString());
  
  switch (event.eventType) {
    case TripEventType.TRIP_COMPLETED:
      await handleTripCompleted(event);
      break;
    case TripEventType.PAYMENT_PROCESSED:
      await handlePaymentProcessed(event);
      break;
    case TripEventType.RATING_SUBMITTED:
      await handleRatingSubmitted(event);
      break;
  }
}

async function startConsumer(): Promise<void> {
  await consumer.connect();
  await consumer.subscribe({ topic: 'trips', fromBeginning: false });
  
  await consumer.run({
    eachMessage: async (payload) => {
      try {
        await processMessage(payload);
      } catch (error) {
        console.error('Failed to process message:', error);
        // Dead letter queue
        await publishToDLQ(payload);
      }
    },
  });
}
```

---

## 10. Multi-Tenant SaaS

### Tenant Isolation Strategy

```typescript
// tenancy/middleware.ts
import { Request, Response, NextFunction } from 'express';

export interface TenantContext {
  tenantId: string;
  subdomain: string;
  config: TenantConfig;
}

export function tenantMiddleware() {
  return async (req: Request, res: Response, next: NextFunction) => {
    // Extract tenant from subdomain
    const host = req.hostname;
    const subdomain = host.split('.')[0];
    
    // Load tenant configuration
    const tenant = await getTenantBySubdomain(subdomain);
    if (!tenant) {
      return res.status(404).json({ error: 'Tenant not found' });
    }
    
    // Attach to request context
    req.tenant = {
      tenantId: tenant.id,
      subdomain: tenant.subdomain,
      config: tenant.config,
    };
    
    next();
  };
}

// Database connection with tenant isolation
export function getTenantConnection(tenantId: string): Pool {
  // Schema-based isolation
  return getPool().on('connect', (client) => {
    client.query(`SET search_path TO tenant_${tenantId}, public`);
  });
}
```

### Tenant Configuration

```typescript
// tenancy/config.ts
interface TenantConfig {
  branding: {
    primaryColor: string;
    logo: string;
    appName: string;
  };
  features: {
    pooling: boolean;
    scheduling: boolean;
    subscription: boolean;
    cashPayment: boolean;
  };
  pricing: {
    vehicleTypes: string[];
    commissionRate: number;
    surgeCap: number;
  };
  payments: {
    provider: 'stripe' | 'paystack' | 'flutterwave';
    credentials: EncryptedCredentials;
  };
  zones: {
    serviceArea: GeoJSON;
    surgZones: SurgeZone[];
  };
}
```

---

*This technical implementation guide is maintained by the RideFlow Engineering Team. Last updated: November 2025*
