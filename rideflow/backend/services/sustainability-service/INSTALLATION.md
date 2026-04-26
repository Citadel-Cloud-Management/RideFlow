# Sustainability Service - Installation Guide

## Quick Start

### 1. Install New Dependencies

```bash
cd C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/backend/services/sustainability-service

# Install new dependencies
npm install kafkajs jsonwebtoken dotenv
npm install -D @types/jsonwebtoken
```

### 2. Update Environment Variables

Update your `.env` file with the new configuration options:

```bash
# Add these to your existing .env file:

# Service-to-Service Authentication
SERVICE_API_KEY=dev-service-key-change-in-production

# Tree Planting Partner API (Mock)
TREE_PLANTING_API_URL=https://api.onetreeplanted.org/v1
TREE_PLANTING_API_KEY=mock-api-key
TREE_PLANTING_PARTNER_ID=rideflow-partner-001

# Carbon Offset Pricing
CARBON_OFFSET_PRICE_PER_KG=0.015

# Feature Flags
ENABLE_KAFKA=true
ENABLE_TREE_PLANTING=true
ENABLE_ACHIEVEMENTS=true

# Logging
LOG_LEVEL=info
```

### 3. Update Main Entry Point (Optional)

You have two options:

**Option A: Replace index.ts**
```bash
# Backup original
mv src/index.ts src/index.original.ts

# Use enhanced version
mv src/index.enhanced.ts src/index.ts
```

**Option B: Update existing index.ts**
Manually merge the changes from `src/index.enhanced.ts` into your existing `src/index.ts`:
- Import and use error middleware
- Import and initialize Kafka
- Add graceful shutdown handlers

### 4. Database Updates

Ensure your Prisma schema has the `TreePlanting` model:

```prisma
model TreePlanting {
  id                    String   @id @default(uuid())
  userId                String
  treesPlanted          Int
  creditsUsed           Int
  location              String
  projectName           String
  projectId             String
  estimatedPlantingDate DateTime
  plantedAt             DateTime?
  co2OffsetKgPerYear    Float
  status                String   @default("pending") // pending, confirmed, planted
  partnerReference      String?
  createdAt             DateTime @default(now())
  updatedAt             DateTime @updatedAt

  @@index([userId])
  @@index([status])
}
```

If it's missing, add it and run:
```bash
npm run prisma:migrate
npm run prisma:generate
```

### 5. Start the Service

```bash
# Development mode
npm run dev

# Production mode
npm run build
npm start
```

### 6. Verify Installation

Test the health endpoint:
```bash
curl http://localhost:3019/health
```

Test carbon calculation:
```bash
curl "http://localhost:3019/sustainability/carbon/trip?distance=10&vehicleType=electric"
```

## File Structure

```
sustainability-service/
├── src/
│   ├── services/
│   │   ├── carbonService.ts           ✨ NEW - Carbon calculations
│   │   ├── treePlantingService.ts     ✨ NEW - Tree planting integration
│   │   ├── ecoScoreService.ts         ✨ NEW - Eco-score & achievements
│   │   └── sustainabilityService.ts   ✅ EXISTING - Core service
│   ├── middleware/
│   │   ├── auth.ts                    ✨ NEW - JWT authentication
│   │   └── errorHandler.ts            ✨ NEW - Error handling
│   ├── routes/
│   │   ├── enhancedRoutes.ts          ✨ NEW - New API endpoints
│   │   └── sustainabilityRoutes.ts    ✅ EXISTING - Original routes
│   ├── utils/
│   │   └── kafka.ts                   ✨ NEW - Kafka event publisher
│   ├── index.ts                       ✅ EXISTING - Original entry
│   └── index.enhanced.ts              ✨ NEW - Enhanced entry point
├── package.json                       ✅ UPDATE NEEDED
├── package.json.new                   ✨ NEW - Updated dependencies
├── .env.example                       ✅ UPDATE NEEDED
├── IMPLEMENTATION_SUMMARY.md          ✨ NEW - Full documentation
└── INSTALLATION.md                    ✨ NEW - This file
```

## API Endpoints

### New Carbon Endpoints
- `GET /sustainability/carbon/trip` - Calculate trip emissions
- `GET /sustainability/carbon/footprint` - Get user carbon footprint
- `GET /sustainability/carbon/saved` - Get emissions saved
- `POST /sustainability/carbon/offset` - Calculate carbon offset
- `GET /sustainability/carbon/compare` - Compare transport modes

### New Tree Planting Endpoints
- `POST /sustainability/trees/plant` - Plant trees
- `GET /sustainability/trees/my-trees` - Get user's trees
- `GET /sustainability/trees/certificate/:id` - Get certificate
- `GET /sustainability/trees/projects` - Get projects
- `GET /sustainability/trees/leaderboard` - Get leaderboard

### New Eco-Score Endpoints
- `GET /sustainability/eco-score` - Get eco-score
- `GET /sustainability/insights` - Get insights
- `POST /sustainability/achievements/check` - Check achievements
- `POST /sustainability/bonus` - Award bonus credits

### New Dashboard Endpoints
- `GET /sustainability/dashboard` - Comprehensive dashboard
- `GET /sustainability/stats` - Platform statistics

### Existing Endpoints
All original endpoints in `/sustainability/*` remain functional.

## Dependencies

### New Runtime Dependencies
- `kafkajs@^2.2.4` - Kafka client for event streaming
- `jsonwebtoken@^9.0.2` - JWT token handling
- `dotenv@^16.3.1` - Environment variable management

### New Dev Dependencies
- `@types/jsonwebtoken@^9.0.5` - TypeScript types for JWT

### Existing Dependencies (No Changes)
- `@prisma/client@^5.7.1`
- `express@^4.18.2`
- `ioredis@^5.3.2`
- `uuid@^9.0.1`
- `zod@^3.22.4`
- `geolib@^3.3.4`
- `axios@^1.6.2`

## Troubleshooting

### Kafka Connection Issues
If Kafka is not available, the service will:
- Log a warning in development mode
- Continue running without Kafka (events logged to console)
- Fail to start in production mode

To disable Kafka temporarily:
```bash
ENABLE_KAFKA=false npm run dev
```

### Database Connection
Ensure PostgreSQL is running and the connection string is correct in `.env`.

### Redis Connection
The service uses Redis for caching. Ensure Redis is running on the configured port.

### Port Already in Use
If port 3019 is taken, change it in `.env`:
```bash
PORT=3020
```

## Next Steps

1. ✅ Install dependencies
2. ✅ Update environment variables
3. ✅ Update database schema (if needed)
4. ✅ Start the service
5. ✅ Test endpoints
6. 🔄 Integrate with other services
7. 🔄 Deploy to staging/production

## Support

For issues or questions:
- Check `IMPLEMENTATION_SUMMARY.md` for detailed documentation
- Review the code comments in each service file
- Check the original `sustainabilityService.ts` for integration examples

## Production Checklist

Before deploying to production:
- [ ] Update `JWT_SECRET` with a strong secret key
- [ ] Update `SERVICE_API_KEY` with a secure key
- [ ] Configure real tree planting API credentials
- [ ] Set up Kafka cluster (not localhost)
- [ ] Configure Redis cluster
- [ ] Set `NODE_ENV=production`
- [ ] Enable error tracking (e.g., Sentry)
- [ ] Set up monitoring and alerts
- [ ] Review and update CORS origins
- [ ] Configure log aggregation
