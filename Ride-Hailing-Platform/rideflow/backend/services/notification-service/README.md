# Notification Service

## Overview
The Notification Service handles all communication channels for the RideFlow platform including push notifications (via Firebase), SMS (via Twilio/Termii), and email notifications. It manages notification preferences, device tokens, and provides both real-time and batch notification capabilities. The service is event-driven and consumes events from other services to trigger notifications.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Cache: Redis (for notification queues and preferences)
- Message Broker: Kafka

## Dependencies

### Internal Services
None - Notification Service is called by other services but doesn't make outbound service calls

### External APIs
- **Firebase Cloud Messaging (FCM)** - Push notifications
- **Twilio** - SMS delivery
- **Termii** - SMS delivery (African provider)
- **SMTP** - Email delivery

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3005 |
| SERVICE_NAME | Yes | Service name | notification-service |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000 |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | Yes | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | Yes | Kafka client ID | notification-service |
| KAFKA_GROUP_ID | Yes | Kafka consumer group | notification-service-group |
| JWT_SECRET | Yes | JWT verification secret | your-jwt-secret |

### Firebase Configuration

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| FIREBASE_PROJECT_ID | No | Firebase project ID | rideflow-app |
| FIREBASE_PRIVATE_KEY | No | Firebase private key | -----BEGIN PRIVATE KEY----- |
| FIREBASE_CLIENT_EMAIL | No | Firebase client email | firebase-adminsdk@... |

### SMS Configuration

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| SMS_PROVIDER | Yes | SMS provider | mock, twilio, termii |
| TWILIO_ACCOUNT_SID | No | Twilio account SID | ACxxxxx |
| TWILIO_AUTH_TOKEN | No | Twilio auth token | your_auth_token |
| TWILIO_FROM_NUMBER | No | Twilio phone number | +1234567890 |
| TERMII_API_KEY | No | Termii API key | your_termii_api_key |
| TERMII_SENDER_ID | No | Termii sender ID | RideFlow |

### Email Configuration

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| SMTP_HOST | No | SMTP server host | smtp.gmail.com |
| SMTP_PORT | No | SMTP server port | 587 |
| SMTP_USER | No | SMTP username | user@example.com |
| SMTP_PASS | No | SMTP password | your_password |
| EMAIL_FROM | Yes | Sender email address | noreply@rideflow.com |

## API Endpoints

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/health | Health check | No |
| POST | /api/v1/notifications/push | Send push notification | Yes |
| POST | /api/v1/notifications/sms | Send SMS | Yes |
| POST | /api/v1/notifications/email | Send email | Yes |
| POST | /api/v1/notifications/devices | Register device token | Yes |
| DELETE | /api/v1/notifications/devices | Unregister device token | Yes |
| GET | /api/v1/notifications/users/:userId/preferences | Get notification preferences | Yes |
| PUT | /api/v1/notifications/users/:userId/preferences | Update notification preferences | Yes |
| POST | /api/v1/notifications/bulk | Send bulk notifications | Yes |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| notification.events | push.sent | Push notification sent |
| notification.events | sms.sent | SMS sent |
| notification.events | email.sent | Email sent |
| notification.events | notification.failed | Notification failed to send |
| notification.events | device.registered | Device token registered |

### Consumed Events
| Topic | Event | Handler |
|-------|-------|---------|
| ride.events | ride.matched | Notify rider of driver assignment |
| ride.events | ride.accepted | Notify rider driver accepted |
| ride.events | ride.driver_arrived | Notify rider driver arrived |
| ride.events | ride.started | Notify rider ride started |
| ride.events | ride.completed | Notify rider/driver ride completed |
| ride.events | ride.cancelled | Notify affected parties |
| payment.events | payment.completed | Send payment receipt |
| payment.events | payment.failed | Notify payment failure |
| driver.events | driver.approved | Notify driver of approval |
| user.events | user.registered | Send welcome notification |

## Database Schema

### Redis Data Structures

**Device Tokens**:
- Key: `device:{userId}:tokens`
- Type: Set
- Value: FCM device tokens

**Notification Queue**:
- Key: `notification:queue`
- Type: List
- Value: Pending notifications (FIFO)

**User Preferences**:
- Key: `user:{userId}:notification_prefs`
- Type: Hash
- Fields: push_enabled, sms_enabled, email_enabled, ride_updates, promotions, etc.

**Rate Limiting**:
- Key: `notification:ratelimit:{userId}:{channel}`
- Type: Counter
- TTL: 1 hour

## Notification Types

### Ride Notifications
- Driver matched to ride
- Driver accepted/declined
- Driver arriving soon
- Driver arrived at pickup
- Ride started
- Ride completed
- Ride cancelled

### Payment Notifications
- Payment successful
- Payment receipt
- Payment failed
- Refund processed

### Account Notifications
- Welcome email
- Account verification
- Password reset
- Driver approval/rejection
- Account suspension

### Marketing Notifications
- Promotional offers
- Referral bonuses
- Loyalty rewards

## Local Development

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.example .env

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

## Notification Templates

Templates stored for:
- Push notifications (title + body)
- SMS messages (160 chars max)
- Email templates (HTML + plain text)

Variables supported: `{rider_name}`, `{driver_name}`, `{pickup_address}`, `{fare}`, etc.

## Rate Limiting
- Per user, per channel limits
- Default: 10 push/hour, 5 SMS/hour, 20 email/hour
- Prevents notification spam
- Configurable per notification type

## Retry Strategy
- Failed notifications queued for retry
- Exponential backoff: 1min, 5min, 30min
- Max 3 retry attempts
- Dead letter queue for permanent failures

## Health Checks
- Endpoint: `GET /api/v1/health`
- Checks: Redis connection, Firebase connectivity
- Response: `{ status: 'healthy', service: 'notification-service' }`

## Deployment
- Docker image: `rideflow/notification-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/notification-service.yaml`
- Requires: Redis instance, Kafka cluster
- Scaling: Horizontally scalable with Kafka consumer groups
