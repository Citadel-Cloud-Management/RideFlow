# Auth Service

## Overview
The Auth Service handles all authentication, authorization, and session management for the RideFlow platform. It supports multiple authentication methods including email/password, phone OTP, and OAuth (Google, Apple, Facebook). The service manages JWT tokens, refresh tokens, password resets, and phone verification.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Database: PostgreSQL
- Cache/Session Store: Redis
- Message Broker: Kafka (optional)

## Dependencies

### Internal Services
None - Auth Service is standalone and does not depend on other services

### External APIs
- **Twilio** - SMS/OTP delivery via Twilio Verify
- **Google OAuth** - Google Sign-In
- **Apple OAuth** - Sign in with Apple
- **Facebook OAuth** - Facebook Login
- **SendGrid/AWS SES/SMTP** - Email delivery for password resets

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3001 |
| DATABASE_URL | Yes | PostgreSQL connection | postgresql://postgres:postgres@localhost:5432/rideflow |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | No | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | No | Kafka client ID | auth-service |
| JWT_SECRET | Yes | JWT signing secret | your_jwt_secret_minimum_32_characters_here |
| JWT_REFRESH_SECRET | Yes | Refresh token secret | your_refresh_secret_minimum_32_characters_here |
| JWT_EXPIRES_IN | Yes | Access token expiry | 15m |
| JWT_REFRESH_EXPIRES_IN | Yes | Refresh token expiry | 7d |
| GOOGLE_CLIENT_ID | No | Google OAuth client ID | your_google_client_id |
| GOOGLE_CLIENT_SECRET | No | Google OAuth secret | your_google_client_secret |
| APPLE_CLIENT_ID | No | Apple client ID | your_apple_client_id |
| APPLE_TEAM_ID | No | Apple team ID | your_apple_team_id |
| APPLE_KEY_ID | No | Apple key ID | your_apple_key_id |
| FACEBOOK_APP_ID | No | Facebook app ID | your_facebook_app_id |
| FACEBOOK_APP_SECRET | No | Facebook app secret | your_facebook_app_secret |
| TWILIO_ACCOUNT_SID | No | Twilio account SID | ACxxxxx |
| TWILIO_AUTH_TOKEN | No | Twilio auth token | your_auth_token |
| TWILIO_PHONE_NUMBER | No | Twilio phone number | +1234567890 |
| TWILIO_VERIFY_SERVICE_SID | No | Twilio Verify service | VAxxxxx |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000,http://localhost:5173 |
| EMAIL_PROVIDER | No | Email provider | mock, sendgrid, ses, smtp |
| EMAIL_FROM | Yes | Sender email | noreply@rideflow.com |
| FRONTEND_URL | Yes | Frontend URL | http://localhost:3000 |
| SENDGRID_API_KEY | No | SendGrid API key | SG.xxxxx |
| RATE_LIMIT_WINDOW_MS | No | Rate limit window | 900000 |
| RATE_LIMIT_MAX_REQUESTS | No | Max auth requests | 5 |

## API Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /health | Health check | No |
| POST | /api/v1/auth/register | Register new user | No |
| POST | /api/v1/auth/login | Login with email/password | No |
| POST | /api/v1/auth/login/phone | Request OTP for phone login | No |
| POST | /api/v1/auth/login/phone/resend | Resend OTP | No |
| POST | /api/v1/auth/login/phone/verify | Verify OTP and login | No |
| POST | /api/v1/auth/oauth/:provider | OAuth login (google, apple, facebook) | No |
| POST | /api/v1/auth/refresh | Refresh access token | No |
| POST | /api/v1/auth/logout | Logout current session | Yes |
| POST | /api/v1/auth/logout/all | Logout all sessions | Yes |
| GET | /api/v1/auth/me | Get current user | Yes |
| POST | /api/v1/auth/password/change | Change password | Yes |
| POST | /api/v1/auth/password/reset/request | Request password reset | No |
| POST | /api/v1/auth/password/reset/verify | Verify reset token | No |
| POST | /api/v1/auth/password/reset/confirm | Confirm password reset | No |
| POST | /api/v1/auth/phone/send-otp | Send OTP to verify phone | Yes |
| POST | /api/v1/auth/phone/verify | Verify phone for user | Yes |
| POST | /api/v1/auth/verify-token | Verify token (internal) | No |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| user.events | user.registered | New user registration |
| user.events | user.login | Successful login |
| user.events | user.logout | User logout |
| user.events | password.changed | Password change |
| user.events | phone.verified | Phone verification completed |

### Consumed Events
None - Auth Service does not consume events

## Database Schema

### Main Tables
- **users** - User accounts (email, phone, password hash, verification status)
- **sessions** - Active user sessions with refresh tokens
- **otp_codes** - OTP codes for phone verification
- **password_reset_tokens** - Password reset tokens
- **oauth_accounts** - OAuth provider linkages

Note: Uses PostgreSQL (schema managed via migrations, not Prisma for this service)

## Local Development

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

# Run database migrations
npm run migrate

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

## Security Features
- **Password Hashing**: bcrypt with salt rounds
- **JWT Tokens**: Signed with HS256
- **Refresh Tokens**: Separate secret, stored in Redis
- **Rate Limiting**: Protects against brute force
- **OTP Expiry**: 10-minute validity for OTP codes
- **Session Management**: Redis-backed session store

## Health Checks
- Endpoint: `GET /health`
- Checks: PostgreSQL connection, Redis connection
- Response: `{ status: 'healthy', service: 'auth-service', timestamp: '...' }`

## Deployment
- Docker image: `rideflow/auth-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/auth-service.yaml`
- Requires: PostgreSQL database, Redis instance
