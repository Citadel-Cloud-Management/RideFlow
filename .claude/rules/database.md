# Prisma / PostgreSQL Rules

## Schema Conventions

- Table names: `snake_case`, plural (mapped via `@@map`)
- Field names: `camelCase` in Prisma, mapped to `snake_case` in DB
- Primary keys: `id` as UUID (`@default(uuid())`)
- Timestamps: always include `createdAt` and `updatedAt`
- Soft deletes: use `deletedAt DateTime?` — never hard delete user data

```prisma
model Ride {
  id            String     @id @default(uuid())
  riderId       String     @map("rider_id")
  driverId      String?    @map("driver_id")
  status        RideStatus @default(REQUESTED)
  pickupLat     Float      @map("pickup_lat")
  pickupLng     Float      @map("pickup_lng")
  fareAmount    Decimal?   @map("fare_amount") @db.Decimal(10, 2)
  createdAt     DateTime   @default(now()) @map("created_at")
  updatedAt     DateTime   @updatedAt @map("updated_at")
  deletedAt     DateTime?  @map("deleted_at")

  rider  User   @relation("RiderRides", fields: [riderId], references: [id])
  driver User?  @relation("DriverRides", fields: [driverId], references: [id])

  @@map("rides")
  @@index([riderId])
  @@index([driverId])
  @@index([status])
  @@index([createdAt])
}
```

## Migration Naming

- Format: `YYYYMMDDHHMMSS_descriptive_name`
- Examples: `20260418120000_add_ride_cancellation_fields`, `20260418130000_create_payment_table`
- One logical change per migration — never combine unrelated changes
- Always review generated SQL before applying

## Indexes

- Index every foreign key column
- Index columns used in WHERE clauses and ORDER BY
- Composite indexes for multi-column queries (order matters — most selective first)
- Unique indexes for business constraints (e.g., `@@unique([riderId, status])` for active rides)
- Partial indexes via raw SQL migrations for conditional queries

## Query Optimization

- Always use `select` to fetch only needed fields — avoid `SELECT *`
- Use `include` sparingly — prefer explicit `select` with nested relations
- Paginate all list queries — never return unbounded results
- Use `findFirst` over `findMany` when expecting single result
- Batch writes with `createMany` and transactions

```typescript
// Good: select only what you need
const ride = await prisma.ride.findUnique({
  where: { id: rideId },
  select: { id: true, status: true, fareAmount: true, rider: { select: { name: true } } }
});

// Good: transaction for multi-table writes
await prisma.$transaction([
  prisma.ride.update({ where: { id }, data: { status: 'COMPLETED' } }),
  prisma.payment.create({ data: { rideId: id, amount: fare } })
]);
```

## Connection Pooling

- Use PgBouncer in production (transaction pooling mode)
- Set `connection_limit` in Prisma to match PgBouncer pool size
- Connection string format: `postgresql://user:pass@pgbouncer:6432/db?pgbouncer=true`
- Dev environment connects directly to PostgreSQL (no PgBouncer)

## Row Level Security

- Enable RLS on multi-tenant tables where services share a database
- Apply RLS policies for rider/driver data isolation
- Service accounts bypass RLS — application-level auth enforces access

## Seed Scripts

- Maintain `prisma/seed.ts` per service for local development
- Seed script must be idempotent (use `upsert`)
- Include realistic test data covering edge cases
- Never seed production credentials or real user data

## Backup and Recovery

- Automated daily backups via AWS RDS snapshots
- Point-in-time recovery enabled with 7-day retention
- Test restore procedure quarterly
- Document recovery runbook with RTO/RPO targets
