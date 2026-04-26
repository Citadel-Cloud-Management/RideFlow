# User Service

## Overview
The User Service manages all rider-related data and operations including profiles, favorites, addresses, preferences, notification settings, and emergency contacts. It provides comprehensive user management functionality for the RideFlow platform, supporting both riders and basic user operations.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Cache: Redis

## Dependencies

### Internal Services
None - User Service operates independently but is called by other services

### External APIs
- **AWS S3** (optional) - Profile photo storage
- **Local Storage** (default) - File storage

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3002 |
| DATABASE_URL | Yes | PostgreSQL connection | postgresql://postgres:postgres@localhost:5432/rideflow |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | No | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | No | Kafka client ID | user-service |
| JWT_SECRET | Yes | JWT verification secret | your_jwt_secret_minimum_32_characters_here |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000,http://localhost:5173 |
| MAX_FILE_SIZE | No | Max upload size in bytes | 5242880 (5MB) |
| UPLOAD_PATH | No | Local upload directory | ./uploads |
| STORAGE_PROVIDER | No | Storage provider | local, s3 |
| LOCAL_UPLOAD_DIR | No | Local upload directory | ./uploads |
| PUBLIC_URL | No | Public URL for files | http://localhost:3002/uploads |
| AWS_S3_BUCKET | No | S3 bucket name | rideflow-uploads |
| AWS_REGION | No | AWS region | us-east-1 |
| AWS_ACCESS_KEY_ID | No | AWS access key | your_access_key |
| AWS_SECRET_ACCESS_KEY | No | AWS secret key | your_secret_key |
| CDN_URL | No | CDN URL for assets | https://cdn.rideflow.com |

## API Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /health | Health check | No |
| GET | /ready | Readiness check (with DB) | No |
| GET | /api/v1/users/me | Get current user | Yes |
| GET | /api/v1/users/:id | Get user by ID | Yes |
| PUT | /api/v1/users/:id | Update user | Yes |
| DELETE | /api/v1/users/:id | Delete user | Yes |
| GET | /api/v1/users | List users (admin) | Yes |
| GET | /api/v1/users/search | Search users | Yes |
| GET | /api/v1/users/:id/profile | Get user profile | Yes |
| PUT | /api/v1/users/:id/profile | Update profile | Yes |
| POST | /api/v1/users/:id/avatar | Upload avatar | Yes |
| POST | /api/v1/users/profile/complete | Complete profile (new users) | Yes |
| GET | /api/v1/users/:id/favorites | Get saved locations | Yes |
| POST | /api/v1/users/:id/favorites | Add favorite location | Yes |
| PUT | /api/v1/users/:id/favorites/:favoriteId | Update favorite | Yes |
| DELETE | /api/v1/users/:id/favorites/:favoriteId | Remove favorite | Yes |
| GET | /api/v1/users/:id/addresses | Get addresses | Yes |
| POST | /api/v1/users/:id/addresses | Add address | Yes |
| PUT | /api/v1/users/:id/addresses/:addressId | Update address | Yes |
| DELETE | /api/v1/users/:id/addresses/:addressId | Remove address | Yes |
| GET | /api/v1/users/:id/preferences | Get user preferences | Yes |
| PUT | /api/v1/users/:id/preferences | Set preferences | Yes |
| DELETE | /api/v1/users/:id/preferences/:key | Remove preference | Yes |
| GET | /api/v1/users/:id/notifications | Get notification settings | Yes |
| PUT | /api/v1/users/:id/notifications | Update notification settings | Yes |
| GET | /api/v1/users/:id/emergency-contacts | Get emergency contacts | Yes |
| POST | /api/v1/users/:id/emergency-contacts | Add emergency contact | Yes |
| PUT | /api/v1/users/:id/emergency-contacts/:contactId | Update emergency contact | Yes |
| DELETE | /api/v1/users/:id/emergency-contacts/:contactId | Remove emergency contact | Yes |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| user.events | profile.updated | User profile updated |
| user.events | profile.completed | New user completed profile |
| user.events | avatar.uploaded | Profile photo uploaded |
| user.events | user.deleted | User account deleted |

### Consumed Events
None - User Service does not consume events

## Database Schema

### Main Tables (Prisma)
- **users** - Core user data (email, phone, name, role, status)
- **profiles** - Extended profile information (bio, DOB, gender, verification, rating)
- **favorites** - Saved locations (home, work, custom)
- **addresses** - User addresses with geolocation
- **user_preferences** - Key-value preferences
- **notification_settings** - Push, SMS, email notification preferences
- **emergency_contacts** - Emergency contact information

### Key Relationships
- User 1:1 Profile
- User 1:N Favorites
- User 1:N Addresses
- User 1:N UserPreferences
- User 1:1 NotificationSettings
- User 1:N EmergencyContacts

## Local Development

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Run database migrations
npx prisma migrate dev

# Generate Prisma client
npx prisma generate

# Start development server
npm run dev

# Build for production
npm run build

# Start production server
npm start
```

## Testing

```bash
# Run unit tests
npm test

# Run tests with coverage
npm run test:coverage

# Run tests in watch mode
npm test:watch
```

## File Upload
- Supports avatar/profile photo uploads
- Default: Local file system storage
- Optional: AWS S3 with CloudFront CDN
- Max file size: 5MB (configurable)
- Supported formats: JPEG, PNG, GIF

## Health Checks
- Endpoint: `GET /health` - Basic health check
- Endpoint: `GET /ready` - Includes database connectivity check
- Response: `{ status: 'healthy', service: 'user-service', database: 'connected', timestamp: '...' }`

## Deployment
- Docker image: `rideflow/user-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/user-service.yaml`
- Requires: PostgreSQL database, Redis instance
- Optional: S3 bucket for file storage
