---
name: scaffold
description: Generate a new microservice from the RideFlow template with full project structure.
---

# Scaffold New Microservice

## Arguments
- `--name` (required): service name in kebab-case (e.g., `notification-service`)
- `--with-kafka` (optional): include Kafka producer/consumer setup
- `--with-redis` (optional): include Redis client and caching layer

## Steps

1. **Validate**: Confirm `--name` is kebab-case. Check that `Ride-Hailing-Platform/rideflow/backend/services/<name>` does not already exist.

2. **Create directory structure**:
   ```
   backend/services/<name>/
   ├── src/
   │   ├── api/
   │   │   └── routes.ts
   │   ├── controllers/
   │   │   └── index.ts
   │   ├── services/
   │   │   └── index.ts
   │   ├── repositories/
   │   │   └── index.ts
   │   ├── config/
   │   │   └── index.ts
   │   ├── middleware/
   │   │   └── errorHandler.ts
   │   ├── types/
   │   │   └── index.ts
   │   └── index.ts
   ├── prisma/
   │   └── schema.prisma
   ├── tests/
   │   ├── unit/
   │   │   └── .gitkeep
   │   ├── integration/
   │   │   └── .gitkeep
   │   └── setup.ts
   ├── Dockerfile
   ├── package.json
   ├── tsconfig.json
   ├── .env.example
   └── README.md
   ```

3. **Generate package.json**: Include scripts for `build`, `dev`, `start`, `test`, `lint`, `prisma:generate`, `prisma:migrate`. Use workspace dependencies consistent with other services (Express, Prisma, pino, zod, typescript, jest, ts-jest, supertest).

4. **Generate tsconfig.json**: Extend from root `tsconfig.base.json` if it exists. Set `outDir` to `dist/`, `rootDir` to `src/`, strict mode enabled.

5. **Generate Dockerfile**: Multi-stage build — install deps, build TypeScript, copy dist to slim production image. Expose port from env. Use `node:20-alpine`.

6. **Generate src/index.ts**: Express app with health endpoint (`/health`), graceful shutdown, pino logger, error handling middleware.

7. **Generate Prisma schema**: Basic schema with datasource (PostgreSQL), generator, and a placeholder model.

8. **If `--with-kafka`**: Add `kafkajs` to dependencies. Create `src/messaging/kafka.ts` with producer and consumer setup, topic configuration, and graceful disconnect.

9. **If `--with-redis`**: Add `ioredis` to dependencies. Create `src/database/redis.ts` with connection, health check, and cache helper functions.

10. **Generate config/index.ts**: Load env vars with validation (zod schema), export typed config object.

11. **Generate tests/setup.ts**: Jest setup with test database URL override and cleanup hooks.

12. **Run `npm install`** in the new service directory (or `pnpm install` if pnpm is the package manager).

13. **Verify**: Run `npx tsc --noEmit` to confirm the scaffolded code compiles without errors.

14. **Print summary**: List all created files and next steps (add routes, define Prisma models, write tests).
