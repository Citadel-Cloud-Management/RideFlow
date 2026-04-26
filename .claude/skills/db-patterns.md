# Prisma/PostgreSQL Patterns

> Database patterns for the RideFlow platform using Prisma ORM with PostgreSQL on RDS.

## Schema Design Conventions

### Naming Conventions

- Models: PascalCase singular (`User`, `Ride`, `Payment`)
- Fields: camelCase (`createdAt`, `driverId`)
- Database columns: snake_case via `@map()` (`created_at`, `driver_id`)
- Tables: snake_case plural via `@@map()` (`users`, `rides`)
- Enums: PascalCase with SCREAMING_SNAKE values

### Standard Model Pattern

```prisma
model Ride {
  id          String     @id @default(uuid()) @db.Uuid
  createdAt   DateTime   @default(now()) @map("created_at")
  updatedAt   DateTime   @updatedAt @map("updated_at")
  deletedAt   DateTime?  @map("deleted_at")

  // Business fields
  status      RideStatus @default(REQUESTED)
  pickupLat   Float      @map("pickup_lat")
  pickupLng   Float      @map("pickup_lng")
  dropoffLat  Float      @map("dropoff_lat")
  dropoffLng  Float      @map("dropoff_lng")
  fareAmount  Decimal    @map("fare_amount") @db.Decimal(10, 2)
  currency    String     @default("USD") @db.VarChar(3)

  // Relations
  riderId     String     @map("rider_id") @db.Uuid
  rider       User       @relation("RiderRides", fields: [riderId], references: [id])
  driverId    String?    @map("driver_id") @db.Uuid
  driver      User?      @relation("DriverRides", fields: [driverId], references: [id])

  // Audit
  createdBy   String?    @map("created_by") @db.Uuid
  metadata    Json?      @default("{}")

  @@index([status])
  @@index([riderId])
  @@index([driverId])
  @@index([createdAt])
  @@index([deletedAt])
  @@map("rides")
}
```

## Migration Best Practices

### Creating Migrations

```bash
# Development: create and apply
npx prisma migrate dev --name add_ride_tracking

# Production: apply only (no schema drift check)
npx prisma migrate deploy

# Reset dev database
npx prisma migrate reset
```

### Safe Migration Steps

1. Always add new columns as nullable or with defaults first
2. Backfill data in a separate migration
3. Then add NOT NULL constraint if needed
4. Never rename columns in production - add new, migrate data, drop old

```prisma
// Step 1: Add nullable column
model Ride {
  newField String? @map("new_field")
}

// Step 2 (data migration): UPDATE rides SET new_field = old_field

// Step 3: Make non-nullable
model Ride {
  newField String @map("new_field")
}
```

## Transactions

### Interactive Transactions

```typescript
// For complex multi-step operations
async function completeRide(rideId: string, fareAmount: number): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // 1. Update ride status
    const ride = await tx.ride.update({
      where: { id: rideId },
      data: { status: 'COMPLETED', fareAmount },
    });

    // 2. Create payment record
    await tx.payment.create({
      data: {
        rideId: ride.id,
        riderId: ride.riderId,
        driverId: ride.driverId!,
        amount: fareAmount,
        currency: ride.currency,
        status: 'PENDING',
      },
    });

    // 3. Update driver earnings
    await tx.driverEarning.upsert({
      where: { driverId: ride.driverId! },
      create: {
        driverId: ride.driverId!,
        totalEarnings: fareAmount * 0.8,
        rideCount: 1,
      },
      update: {
        totalEarnings: { increment: fareAmount * 0.8 },
        rideCount: { increment: 1 },
      },
    });
  }, {
    maxWait: 5000,
    timeout: 10000,
    isolationLevel: 'Serializable',
  });
}
```

### Sequential Transactions (Batch)

```typescript
// For independent operations that should all succeed or fail
const [rides, total] = await prisma.$transaction([
  prisma.ride.findMany({ where, skip, take, orderBy }),
  prisma.ride.count({ where }),
]);
```

## Connection Pooling

### Prisma Client Singleton

```typescript
// src/database/prisma.ts
import { PrismaClient } from '@prisma/client';
import pino from 'pino';

const logger = pino({ name: 'prisma' });

let prisma: PrismaClient;

export function getPrismaClient(): PrismaClient {
  if (!prisma) {
    prisma = new PrismaClient({
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'error' },
        { emit: 'event', level: 'warn' },
      ],
      datasources: {
        db: {
          // Connection pooling via URL params
          // ?connection_limit=10&pool_timeout=20
          url: process.env.DATABASE_URL,
        },
      },
    });

    prisma.$on('query', (e) => {
      if (e.duration > 1000) {
        logger.warn({ query: e.query, duration: e.duration }, 'Slow query detected');
      }
    });

    prisma.$on('error', (e) => {
      logger.error({ error: e }, 'Prisma error');
    });
  }

  return prisma;
}

// Graceful shutdown
export async function disconnectPrisma(): Promise<void> {
  if (prisma) {
    await prisma.$disconnect();
  }
}
```

### Connection Pool Configuration

```env
# PostgreSQL connection with pooling
# connection_limit: max connections in the pool (default: num_cpus * 2 + 1)
# pool_timeout: seconds to wait for a connection (default: 10)
DATABASE_URL="postgresql://user:pass@rds-host:5432/rideflow?connection_limit=20&pool_timeout=20&connect_timeout=10&sslmode=require"
```

## N+1 Prevention

### Problem: N+1 Queries

```typescript
// BAD: N+1 - one query per ride to fetch driver
const rides = await prisma.ride.findMany();
for (const ride of rides) {
  const driver = await prisma.user.findUnique({ where: { id: ride.driverId } }); // N queries
}
```

### Solution 1: Include (Eager Loading)

```typescript
// GOOD: Single query with JOIN
const rides = await prisma.ride.findMany({
  include: {
    driver: { select: { id: true, name: true, phone: true } },
    rider: { select: { id: true, name: true } },
  },
});
```

### Solution 2: Select Only Needed Fields

```typescript
// GOOD: Minimal data fetching
const rides = await prisma.ride.findMany({
  select: {
    id: true,
    status: true,
    fareAmount: true,
    driver: {
      select: { name: true, phone: true },
    },
  },
});
```

### Solution 3: Fluent API for Conditional Loading

```typescript
// Load relations conditionally
async function getRide(id: string, includePayment: boolean) {
  return prisma.ride.findUnique({
    where: { id },
    include: {
      driver: true,
      rider: true,
      ...(includePayment && { payment: true }),
    },
  });
}
```

## Soft Delete Pattern

### Middleware Approach

```typescript
// src/database/softDelete.ts
import { Prisma } from '@prisma/client';

// Automatically filter out soft-deleted records
prisma.$use(async (params, next) => {
  const softDeleteModels = ['User', 'Ride', 'Payment', 'Driver'];

  if (softDeleteModels.includes(params.model ?? '')) {
    if (params.action === 'findMany' || params.action === 'findFirst') {
      params.args.where = { ...params.args.where, deletedAt: null };
    }

    if (params.action === 'findUnique') {
      params.action = 'findFirst';
      params.args.where = { ...params.args.where, deletedAt: null };
    }

    if (params.action === 'delete') {
      params.action = 'update';
      params.args.data = { deletedAt: new Date() };
    }

    if (params.action === 'deleteMany') {
      params.action = 'updateMany';
      params.args.data = { deletedAt: new Date() };
    }
  }

  return next(params);
});
```

## Raw Queries for Complex Operations

```typescript
// Geospatial: Find nearest drivers
const nearbyDrivers = await prisma.$queryRaw<DriverDistance[]>`
  SELECT
    d.id,
    d.name,
    d.latitude,
    d.longitude,
    (
      6371 * acos(
        cos(radians(${pickupLat})) * cos(radians(d.latitude)) *
        cos(radians(d.longitude) - radians(${pickupLng})) +
        sin(radians(${pickupLat})) * sin(radians(d.latitude))
      )
    ) AS distance_km
  FROM drivers d
  WHERE d.status = 'AVAILABLE'
    AND d.deleted_at IS NULL
  HAVING distance_km < ${radiusKm}
  ORDER BY distance_km
  LIMIT ${limit};
`;
```

## Seeding

```typescript
// prisma/seed.ts
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Upsert to make seeding idempotent
  await prisma.user.upsert({
    where: { email: 'admin@rideflow.io' },
    update: {},
    create: {
      email: 'admin@rideflow.io',
      name: 'System Admin',
      role: 'ADMIN',
      status: 'ACTIVE',
      passwordHash: await bcrypt.hash('changeme', 12),
    },
  });
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
```
