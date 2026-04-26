# RideFlow Environment Variables Guide

## Overview

This document provides a comprehensive reference for all environment variables used across RideFlow services. Environment variables are used for configuration, secrets, and feature flags.

## Security Notice

**IMPORTANT**: Never commit actual secrets to version control. Use `.env.example` files as templates and maintain actual `.env` files locally or use a secrets manager in production.

---

## Common Variables (All Services)

These variables are used across multiple services:

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `NODE_ENV` | Yes | `development` | Environment: `development`, `staging`, `production` |
| `PORT` | Yes | Varies | Service HTTP port |
| `LOG_LEVEL` | No | `info` | Logging level: `debug`, `info`, `warn`, `error` |
| `CORS_ORIGINS` | No | `*` | Comma-separated allowed origins |
| `JWT_SECRET` | Yes | - | JWT signing secret (min 32 chars) |

### Database Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `DATABASE_URL` | Yes | - | PostgreSQL connection string |
| `REDIS_URL` | Yes | - | Redis connection string |
| `MONGODB_URL` | Conditional | - | MongoDB connection string (Ride Service) |

**Connection String Formats:**
```bash
# PostgreSQL
DATABASE_URL=postgresql://user:password@host:5432/database?schema=public

# Redis
REDIS_URL=redis://[:password@]host:6379[/database]

# MongoDB
MONGODB_URL=mongodb://[user:password@]host:27017/database
```

### Kafka Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `KAFKA_BROKERS` | Yes | - | Comma-separated broker addresses |
| `KAFKA_CLIENT_ID` | Yes | - | Unique client identifier |
| `KAFKA_GROUP_ID` | No | - | Consumer group ID |

---

## Service-Specific Variables

### API Gateway (Port 3000)

```bash
# Server
NODE_ENV=development
PORT=3000

# Redis (Rate Limiting)
REDIS_URL=redis://localhost:6379

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Rate Limiting
RATE_LIMIT_WINDOW_MS=60000          # Window duration in ms
RATE_LIMIT_MAX_REQUESTS=100         # Max requests per window

# Service URLs
AUTH_SERVICE_URL=http://localhost:3001
USER_SERVICE_URL=http://localhost:3002
DRIVER_SERVICE_URL=http://localhost:3003
NOTIFICATION_SERVICE_URL=http://localhost:3004
PRICING_SERVICE_URL=http://localhost:3005
PAYMENT_SERVICE_URL=http://localhost:3006
MATCHING_SERVICE_URL=http://localhost:3007
SUBSCRIPTION_SERVICE_URL=http://localhost:3008
NEGOTIATION_SERVICE_URL=http://localhost:3009
RIDE_SERVICE_URL=http://localhost:3010
LOYALTY_SERVICE_URL=http://localhost:3012
MAPS_SERVICE_URL=http://localhost:3013
SAFETY_SERVICE_URL=http://localhost:3014
AI_SERVICE_URL=http://localhost:3015
ADMIN_SERVICE_URL=http://localhost:3016
```

---

### Auth Service (Port 3001)

```bash
# Server
NODE_ENV=development
PORT=3001

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=auth-service

# JWT Configuration
JWT_SECRET=your_jwt_secret_minimum_32_characters_here
JWT_REFRESH_SECRET=your_refresh_secret_minimum_32_characters_here
JWT_EXPIRES_IN=15m                  # Access token TTL
JWT_REFRESH_EXPIRES_IN=7d           # Refresh token TTL

# OAuth Providers
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
APPLE_CLIENT_ID=your_apple_client_id
APPLE_TEAM_ID=your_apple_team_id
APPLE_KEY_ID=your_apple_key_id
FACEBOOK_APP_ID=your_facebook_app_id
FACEBOOK_APP_SECRET=your_facebook_app_secret

# OTP/SMS (Twilio)
TWILIO_ACCOUNT_SID=ACxxxxx          # Twilio Account SID
TWILIO_AUTH_TOKEN=your_auth_token   # Twilio Auth Token
TWILIO_PHONE_NUMBER=+1234567890     # Twilio phone number
TWILIO_VERIFY_SERVICE_SID=VAxxxxx   # Twilio Verify service

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Email Configuration
EMAIL_PROVIDER=mock                  # Options: mock, sendgrid, ses, smtp
EMAIL_FROM=noreply@rideflow.com
FRONTEND_URL=http://localhost:3000

# SendGrid (if EMAIL_PROVIDER=sendgrid)
SENDGRID_API_KEY=SG.xxxxx

# AWS SES (if EMAIL_PROVIDER=ses)
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key

# SMTP (if EMAIL_PROVIDER=smtp)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=your_smtp_user
SMTP_PASS=your_smtp_password
```

---

### User Service (Port 3002)

```bash
# Server
NODE_ENV=development
PORT=3002

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=user-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# File Upload
MAX_FILE_SIZE=5242880               # 5MB in bytes
UPLOAD_PATH=./uploads

# Storage Configuration
STORAGE_PROVIDER=local              # Options: local, s3
LOCAL_UPLOAD_DIR=./uploads
PUBLIC_URL=http://localhost:3002/uploads

# AWS S3 (if STORAGE_PROVIDER=s3)
AWS_S3_BUCKET=rideflow-uploads
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
CDN_URL=https://cdn.rideflow.com
```

---

### Driver Service (Port 3003)

```bash
# Server
NODE_ENV=development
PORT=3003
SERVICE_NAME=driver-service
CORS_ORIGINS=http://localhost:3000

# Database
DATABASE_URL=postgresql://rideflow:password@localhost:5432/rideflow_drivers

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=driver-service
KAFKA_GROUP_ID=driver-service-group

# Service URLs
MATCHING_SERVICE_URL=http://localhost:3007
NOTIFICATION_SERVICE_URL=http://localhost:3005

# Authentication
JWT_SECRET=your-jwt-secret

# File Upload
UPLOAD_DIR=./uploads
MAX_FILE_SIZE=5242880               # 5MB for documents
```

---

### Notification Service (Port 3004)

```bash
# Server
NODE_ENV=development
PORT=3004
SERVICE_NAME=notification-service
CORS_ORIGINS=http://localhost:3000

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=notification-service
KAFKA_GROUP_ID=notification-service-group

# Authentication
JWT_SECRET=your-jwt-secret

# Firebase (Push Notifications)
FIREBASE_PROJECT_ID=your-project-id
FIREBASE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----
FIREBASE_CLIENT_EMAIL=firebase-adminsdk@project.iam.gserviceaccount.com

# SMS Provider
SMS_PROVIDER=mock                   # Options: mock, twilio, termii
TWILIO_ACCOUNT_SID=ACxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_FROM_NUMBER=+1234567890
TERMII_API_KEY=your_termii_key
TERMII_SENDER_ID=RideFlow

# Email (SMTP)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email
SMTP_PASS=your_password
EMAIL_FROM=noreply@rideflow.com
```

---

### Pricing Service (Port 3005)

```bash
# Server
NODE_ENV=development
PORT=3005
SERVICE_NAME=pricing-service
CORS_ORIGINS=http://localhost:3000

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=pricing-service

# Authentication
JWT_SECRET=your-jwt-secret

# Base Fares (in local currency)
BASE_FARE_ECONOMY=300
BASE_FARE_COMFORT=500
BASE_FARE_PREMIUM=1000
BASE_FARE_XL=800
BASE_FARE_BIKE=150
BASE_FARE_POOL=200

# Per-KM Rates
PER_KM_RATE_ECONOMY=50
PER_KM_RATE_COMFORT=80
PER_KM_RATE_PREMIUM=150
PER_KM_RATE_XL=100
PER_KM_RATE_BIKE=30
PER_KM_RATE_POOL=35

# Additional Fees
PER_MINUTE_RATE=10
BOOKING_FEE=50
MIN_FARE=500

# Surge Pricing
SURGE_THRESHOLD_HIGH=0.8            # Supply/demand ratio
SURGE_THRESHOLD_CRITICAL=0.9
MAX_SURGE_MULTIPLIER=3.0

# Maps
GOOGLE_MAPS_API_KEY=your_google_maps_key
```

---

### Payment Service (Port 3006)

```bash
# Server
NODE_ENV=development
PORT=3006
SERVICE_NAME=payment-service
CORS_ORIGINS=http://localhost:3000

# Database
DATABASE_URL=postgresql://rideflow:password@localhost:5432/rideflow_payments

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=payment-service

# Authentication
JWT_SECRET=your-jwt-secret

# Paystack
PAYSTACK_SECRET_KEY=sk_test_xxx     # Test key for development
PAYSTACK_PUBLIC_KEY=pk_test_xxx

# Flutterwave
FLUTTERWAVE_SECRET_KEY=FLWSECK_TEST-xxx
FLUTTERWAVE_PUBLIC_KEY=FLWPUBK_TEST-xxx

# Platform Fees
PLATFORM_FEE_PERCENT=20             # 20% platform fee
CANCELLATION_FEE=200                # Fixed cancellation fee
```

---

### Matching Service (Port 3007)

```bash
# Server
NODE_ENV=development
PORT=3007
SERVICE_NAME=matching-service
CORS_ORIGINS=http://localhost:3000

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=matching-service
KAFKA_GROUP_ID=matching-service-group

# Service URLs
DRIVER_SERVICE_URL=http://localhost:3003

# Authentication
JWT_SECRET=your-jwt-secret

# Matching Configuration
MAX_SEARCH_RADIUS_KM=10             # Maximum search radius
DEFAULT_SEARCH_RADIUS_KM=5          # Initial search radius
MAX_DRIVERS_TO_NOTIFY=5             # Drivers to notify per request
DRIVER_ACCEPT_TIMEOUT_SECONDS=30    # Time to accept ride
MIN_DRIVER_RATING=3.5               # Minimum rating to match
```

---

### Subscription Service (Port 3008)

```bash
# Server
NODE_ENV=development
PORT=3008

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=subscription-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Stripe
STRIPE_SECRET_KEY=sk_test_xxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxx

# Subscription Tiers
BASIC_MONTHLY_PRICE=9.99
PREMIUM_MONTHLY_PRICE=19.99
UNLIMITED_MONTHLY_PRICE=29.99
```

---

### Negotiation Service (Port 3009)

```bash
# Server
NODE_ENV=development
PORT=3009

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=negotiation-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Negotiation Settings
MAX_COUNTER_OFFERS=5                # Max back-and-forth offers
NEGOTIATION_TIMEOUT_MINUTES=10      # Negotiation window
MIN_FARE_PERCENTAGE=70              # Min % of estimated fare
MAX_FARE_PERCENTAGE=150             # Max % of estimated fare
```

---

### Ride Service (Port 3010)

```bash
# Server
NODE_ENV=development
PORT=3010
WS_PORT=3011                        # WebSocket port
SERVICE_NAME=ride-service
CORS_ORIGINS=http://localhost:3000,http://localhost:3001

# Database
DATABASE_URL=postgresql://rideflow:password@localhost:5432/rideflow_rides
MONGODB_URL=mongodb://localhost:27017/rideflow_rides
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=ride-service
KAFKA_GROUP_ID=ride-service-group

# Microservices
AUTH_SERVICE_URL=http://localhost:3001
USER_SERVICE_URL=http://localhost:3002
DRIVER_SERVICE_URL=http://localhost:3003
PAYMENT_SERVICE_URL=http://localhost:3004
NOTIFICATION_SERVICE_URL=http://localhost:3005
MATCHING_SERVICE_URL=http://localhost:3007
PRICING_SERVICE_URL=http://localhost:3008

# Authentication
JWT_SECRET=your-jwt-secret

# External APIs
GOOGLE_MAPS_API_KEY=your-google-maps-api-key

# Feature Flags
FEATURE_SURGE_PRICING=true
FEATURE_SCHEDULED_RIDES=true
FEATURE_MULTI_STOP=false

# Timeouts (seconds)
DRIVER_MATCH_TIMEOUT=60             # Find driver timeout
DRIVER_ACCEPT_TIMEOUT=30            # Accept ride timeout
RIDE_IDLE_TIMEOUT=300               # Idle ride timeout
```

---

### Loyalty Service (Port 3012)

```bash
# Server
NODE_ENV=development
PORT=3012

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=loyalty-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Loyalty Program Settings
POINTS_PER_DOLLAR=10                # Points earned per dollar
REDEMPTION_RATE=0.01                # Dollar value per point
TIER_BRONZE_THRESHOLD=0
TIER_SILVER_THRESHOLD=1000
TIER_GOLD_THRESHOLD=5000
TIER_PLATINUM_THRESHOLD=10000
```

---

### Maps Service (Port 3013)

```bash
# Server
NODE_ENV=development
PORT=3013

# Redis
REDIS_URL=redis://localhost:6379

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Maps API Keys
GOOGLE_MAPS_API_KEY=your_google_maps_api_key
MAPBOX_ACCESS_TOKEN=your_mapbox_token

# Cache Settings
GEOCODE_CACHE_TTL=86400             # 24 hours
ROUTE_CACHE_TTL=3600                # 1 hour
```

---

### Safety Service (Port 3014)

```bash
# Server
NODE_ENV=development
PORT=3014

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=safety-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Emergency Services
EMERGENCY_CONTACT_NUMBER=911
SAFETY_ALERT_EMAIL=safety@rideflow.com

# Background Check Provider
CHECKR_API_KEY=your_checkr_api_key
CHECKR_WEBHOOK_SECRET=your_checkr_webhook_secret
```

---

### AI Service (Port 3015)

```bash
# Server
NODE_ENV=development
PORT=3015

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=ai-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# ML Model Settings
MODEL_CACHE_TTL=3600                # Model cache duration
PREDICTION_THRESHOLD=0.7            # Minimum confidence
```

---

### Admin Service (Port 3016)

```bash
# Server
NODE_ENV=development
PORT=3016

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=admin-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Admin Dashboard
ADMIN_EMAIL=admin@rideflow.com
SUPER_ADMIN_EMAILS=superadmin@rideflow.com
```

---

### Pooling Service (Port 3017)

```bash
# Server
NODE_ENV=development
PORT=3017

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=pooling-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Pooling Settings
MAX_POOL_SIZE=4                     # Max riders per pool
MAX_DETOUR_MINUTES=15               # Max detour for pooling
MAX_PICKUP_DISTANCE_KM=2            # Max pickup distance
DISCOUNT_PERCENTAGE=30              # Pool discount
```

---

### Driver Finance Service (Port 3018)

```bash
# Server
NODE_ENV=development
PORT=3018

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=driver-finance-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Payout Settings
MINIMUM_PAYOUT_AMOUNT=25.00
PAYOUT_SCHEDULE=weekly              # Options: daily, weekly, monthly
PLATFORM_FEE_PERCENTAGE=20
TAX_WITHHOLDING_PERCENTAGE=0

# Payment Provider for Payouts
STRIPE_SECRET_KEY=sk_test_xxxxx
```

---

### Sustainability Service (Port 3019)

```bash
# Server
NODE_ENV=development
PORT=3019

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092
KAFKA_CLIENT_ID=sustainability-service

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# Carbon Calculation Settings
AVERAGE_CAR_EMISSIONS_KG_PER_KM=0.21
ELECTRIC_VEHICLE_EMISSIONS_KG_PER_KM=0.05
HYBRID_VEHICLE_EMISSIONS_KG_PER_KM=0.12

# Green Rewards
ECO_POINTS_PER_KG_SAVED=10
GREEN_RIDE_DISCOUNT_PERCENTAGE=5
```

---

### Analytics Service (Port 8000)

```bash
# Server (Python/FastAPI)
DEBUG=true
PORT=8000
HOST=0.0.0.0
APP_NAME=RideFlow Analytics Service
VERSION=1.0.0

# Database
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/rideflow

# Redis
REDIS_URL=redis://localhost:6379

# Kafka
KAFKA_BROKERS=localhost:9092

# Authentication
JWT_SECRET=your_jwt_secret_minimum_32_characters_here

# CORS
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:5173

# Analytics Settings
AGGREGATION_INTERVAL_MINUTES=15
DATA_RETENTION_DAYS=365
REAL_TIME_WINDOW_SECONDS=60
```

---

## Production Environment

### AWS Secrets Manager Integration

In production, secrets are stored in AWS Secrets Manager:

```bash
# Secrets Manager URL
AWS_SECRET_NAME=rideflow/production/secrets
AWS_REGION=us-east-1
AWS_ACCOUNT_ID=992382449461

# Managed Identity (no credentials needed)
AWS_ROLE_ARN=arn:aws:iam::992382449461:role/RideFlowSecretsAccessRole
```

### Kubernetes Secrets

Create secrets in Kubernetes:

```bash
kubectl create secret generic rideflow-secrets \
  --from-literal=JWT_SECRET="your-production-secret" \
  --from-literal=DATABASE_URL="postgresql://..." \
  -n rideflow
```

Reference in deployment:

```yaml
env:
  - name: JWT_SECRET
    valueFrom:
      secretKeyRef:
        name: rideflow-secrets
        key: JWT_SECRET
```

---

## Best Practices

### Required vs Optional

| Category | Required For |
|----------|--------------|
| Database URLs | All services with data |
| JWT_SECRET | All authenticated services |
| Kafka | Event-driven services |
| Payment keys | Payment service only |
| OAuth keys | Auth service (if OAuth enabled) |

### Security Guidelines

1. **Never commit `.env` files** - Use `.env.example` as templates
2. **Use strong secrets** - Minimum 32 characters for JWT
3. **Rotate secrets regularly** - Especially in production
4. **Use managed identities** - Avoid storing cloud credentials
5. **Encrypt at rest** - Use Secrets Manager for production secrets

### Development Tips

1. Copy `.env.example` to `.env` for each service
2. Use `docker-compose` to set shared variables
3. Use different databases per service in development
4. Keep test API keys separate from production

---

## Related Documentation

- [Development Setup](./DEVELOPMENT_SETUP.md)
- [Troubleshooting](./TROUBLESHOOTING.md)
- [Architecture Overview](../architecture/ARCHITECTURE.md)
