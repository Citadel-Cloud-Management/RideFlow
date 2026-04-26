# Admin Service

## Overview
The Admin Service provides comprehensive administrative capabilities for the RideFlow platform. It handles admin authentication, dashboard analytics, user management, driver verification and approval, ride oversight, promotional campaign management, support ticket system, and audit logging. The service implements role-based access control (RBAC) with granular permissions.

## Tech Stack
- Runtime: Node.js 20+
- Framework: Express.js
- Language: TypeScript
- Database: PostgreSQL
- Cache: Redis
- Message Broker: Kafka (optional)

## Dependencies

### Internal Services
Admin Service makes HTTP calls to other services for data aggregation:
- **user-service** - User data and management
- **driver-service** - Driver data and management
- **ride-service** - Ride data and statistics
- **payment-service** - Payment and financial data
- **pricing-service** - Promo code management

### External APIs
None directly

## Environment Variables

| Variable | Required | Description | Example |
|----------|----------|-------------|---------|
| NODE_ENV | Yes | Environment mode | development |
| PORT | Yes | Service port | 3016 |
| DATABASE_URL | Yes | PostgreSQL connection | postgresql://postgres:postgres@localhost:5432/rideflow |
| REDIS_URL | Yes | Redis connection URL | redis://localhost:6379 |
| KAFKA_BROKERS | No | Kafka brokers | localhost:9092 |
| KAFKA_CLIENT_ID | No | Kafka client ID | admin-service |
| JWT_SECRET | Yes | JWT signing secret | your_jwt_secret_minimum_32_characters_here |
| CORS_ORIGINS | Yes | Allowed CORS origins | http://localhost:3000,http://localhost:5173 |
| ADMIN_EMAIL | No | Default admin email | admin@rideflow.com |
| SUPER_ADMIN_EMAILS | No | Super admin emails | superadmin@rideflow.com |
| ENABLE_DEFAULT_ADMIN | No | Enable default admin | false |
| DEFAULT_ADMIN_EMAIL | No | Default admin email | admin@rideflow.com |
| DEFAULT_ADMIN_PASSWORD | No | Default admin password | (leave empty for security) |

## API Endpoints

### Authentication

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| POST | /api/v1/admin/auth/login | Admin login | No |
| GET | /api/v1/admin/auth/me | Get current admin | Yes |

### Dashboard

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/dashboard/stats | Get dashboard statistics | Yes (VIEW_ANALYTICS) |
| GET | /api/v1/admin/dashboard/period-stats | Get period statistics | Yes (VIEW_ANALYTICS) |

### User Management

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/users | List users (paginated) | Yes (VIEW_USERS) |
| GET | /api/v1/admin/users/:userId | Get user details | Yes (VIEW_USERS) |
| PATCH | /api/v1/admin/users/:userId/status | Update user status (ban/suspend) | Yes (BAN_USERS) |

### Driver Management

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/drivers | List drivers (paginated) | Yes (VIEW_DRIVERS) |
| GET | /api/v1/admin/drivers/:driverId | Get driver details | Yes (VIEW_DRIVERS) |
| POST | /api/v1/admin/drivers/:driverId/approve | Approve driver application | Yes (APPROVE_DRIVERS) |
| POST | /api/v1/admin/drivers/:driverId/suspend | Suspend driver | Yes (SUSPEND_DRIVERS) |

### Ride Management

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/rides | List rides (paginated, filtered) | Yes (VIEW_RIDES) |
| GET | /api/v1/admin/rides/:rideId | Get ride details | Yes (VIEW_RIDES) |
| POST | /api/v1/admin/rides/:rideId/cancel | Cancel ride | Yes (CANCEL_RIDES) |

### Promotions

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/promotions | List promotions | Yes (MANAGE_PROMOTIONS) |
| POST | /api/v1/admin/promotions | Create promotion | Yes (MANAGE_PROMOTIONS) |
| PATCH | /api/v1/admin/promotions/:promotionId | Update promotion | Yes (MANAGE_PROMOTIONS) |
| DELETE | /api/v1/admin/promotions/:promotionId | Delete promotion | Yes (MANAGE_PROMOTIONS) |

### Support Tickets

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/tickets | List support tickets | Yes |
| GET | /api/v1/admin/tickets/:ticketId | Get ticket details | Yes |
| POST | /api/v1/admin/tickets/:ticketId/reply | Reply to ticket | Yes |
| PATCH | /api/v1/admin/tickets/:ticketId/status | Update ticket status | Yes |

### Audit Logs

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/audit-logs | Get audit logs | Yes (VIEW_LOGS) |

### Admin Management

| Method | Path | Description | Auth Required |
|--------|------|-------------|---------------|
| GET | /api/v1/admin/admins | List admins | Yes (MANAGE_ADMINS) |
| POST | /api/v1/admin/admins | Create admin | Yes (SUPER_ADMIN) |
| PATCH | /api/v1/admin/admins/:adminId | Update admin | Yes (SUPER_ADMIN) |
| DELETE | /api/v1/admin/admins/:adminId | Delete admin | Yes (SUPER_ADMIN) |

## Events

### Published Events (Kafka)
| Topic | Event | Description |
|-------|-------|-------------|
| admin.events | admin.login | Admin logged in |
| admin.events | admin.created | New admin created |
| admin.events | admin.updated | Admin updated |
| admin.events | admin.deleted | Admin deleted |
| admin.events | user.status.changed | User status changed by admin |
| admin.events | driver.approved | Driver approved |
| admin.events | driver.suspended | Driver suspended |
| admin.events | ride.cancelled | Ride cancelled by admin |
| admin.events | promotion.created | Promotion created |

### Consumed Events
None - Admin Service does not consume events

## Database Schema

### Main Tables (PostgreSQL)

- **admins** - Admin user accounts
  - Fields: id, email, password_hash, name, role, status, permissions
  - Roles: SUPER_ADMIN, ADMIN, MODERATOR, SUPPORT

- **admin_sessions** - Active admin sessions

- **audit_logs** - Comprehensive audit trail
  - Fields: admin_id, action, resource_type, resource_id, changes, ip_address, timestamp

- **support_tickets** - Support ticket system
  - Status: open, in_progress, resolved, closed
  - Priority: low, medium, high, urgent

- **ticket_messages** - Ticket conversation history

## Permissions System

### Admin Roles
- **SUPER_ADMIN**: All permissions
- **ADMIN**: Most permissions except admin management
- **MODERATOR**: View and moderate content
- **SUPPORT**: Handle support tickets

### Permissions
- VIEW_ANALYTICS
- VIEW_USERS
- BAN_USERS
- VIEW_DRIVERS
- APPROVE_DRIVERS
- SUSPEND_DRIVERS
- VIEW_RIDES
- CANCEL_RIDES
- MANAGE_PROMOTIONS
- VIEW_LOGS
- MANAGE_ADMINS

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
- Role-based access control (RBAC)
- Permission-based authorization
- Admin session management
- Comprehensive audit logging
- IP address tracking
- Action logging for compliance

## Dashboard Metrics
- Total users (active, suspended)
- Total drivers (pending, approved, online)
- Total rides (today, this week, this month)
- Revenue metrics
- Platform commission
- Active rides count
- Average rating
- Popular routes

## Audit Trail
All admin actions are logged:
- Who performed the action
- What action was performed
- When it was performed
- What was changed
- IP address of admin

## Health Checks
- Endpoint: `GET /api/v1/health`
- Checks: PostgreSQL connection, Redis connection
- Response: `{ status: 'healthy', service: 'admin-service', timestamp: '...' }`

## Deployment
- Docker image: `rideflow/admin-service:latest`
- Kubernetes: See `/infrastructure/kubernetes/base/services/admin-service.yaml`
- Requires: PostgreSQL database, Redis instance
- Security: Deploy behind VPN/firewall, restrict access
