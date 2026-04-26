# RideFlow API Documentation - Index

Complete index of all API documentation files.

## 📚 Overview

This directory contains comprehensive OpenAPI 3.0 documentation for all RideFlow services, example code, and quick reference guides.

**Total Documentation:** Over 7,500 lines of API specifications and examples

## 🗂️ Documentation Structure

### Main Documentation Files

#### 1. **openapi.yaml** (Main Specification)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/openapi.yaml`

Main OpenAPI 3.0 specification file containing:
- API overview and architecture
- Base URLs for all environments
- Common security schemes (Bearer JWT, API Key)
- Shared response schemas
- Common error responses
- Rate limiting information
- Service tags and organization

**Lines:** ~300

---

#### 2. **auth-service.yaml** (Authentication Service)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/auth-service.yaml`

Complete authentication service documentation:

**Endpoints:**
- `POST /auth/register` - User registration
- `POST /auth/login` - Email/password login
- `POST /auth/login/phone` - Request phone OTP
- `POST /auth/login/phone/verify` - Verify OTP
- `POST /auth/oauth/{provider}` - OAuth login (Google, Apple, Facebook)
- `POST /auth/refresh` - Refresh access token
- `POST /auth/logout` - Logout current session
- `POST /auth/logout/all` - Logout all devices
- `GET /auth/me` - Get current user
- `POST /auth/password/change` - Change password
- `POST /auth/password/reset/request` - Request password reset
- `POST /auth/password/reset/verify` - Verify reset token
- `POST /auth/password/reset/confirm` - Confirm password reset
- `POST /auth/verify-token` - Verify JWT token (internal)

**Lines:** ~600

---

#### 3. **user-service.yaml** (User Service)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/user-service.yaml`

User profile and preference management:

**Endpoints:**
- `GET /users/me` - Get current user profile
- `GET /users/{id}` - Get user by ID
- `PUT /users/{id}` - Update user
- `DELETE /users/{id}` - Delete user
- `GET /users/{id}/profile` - Get profile
- `PUT /users/{id}/profile` - Update profile
- `POST /users/{id}/avatar` - Upload avatar
- `POST /users/profile/complete` - Complete profile setup
- `GET/POST /users/{id}/favorites` - Manage favorite locations
- `GET/POST /users/{id}/addresses` - Manage addresses
- `GET/PUT /users/{id}/preferences` - Manage preferences
- `GET/PUT /users/{id}/notifications` - Manage notifications
- `GET/POST /users/{id}/emergency-contacts` - Manage emergency contacts

**Lines:** ~550

---

#### 4. **ride-service.yaml** (Ride Service)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/ride-service.yaml`

Complete ride booking and management:

**Rider Endpoints:**
- `POST /rides/estimate` - Get fare estimate
- `POST /rides` - Create ride request
- `GET /rides/{id}` - Get ride details
- `GET /rides/{id}/status` - Get ride status
- `GET /rides/{id}/tracking` - Real-time tracking
- `POST /rides/{id}/cancel` - Cancel ride
- `POST /rides/{id}/rating` - Rate ride
- `GET /rides/rider/active` - Get active ride
- `GET /rides/rider/history` - Get ride history

**Driver Endpoints:**
- `POST /rides/{id}/accept` - Accept ride
- `POST /rides/{id}/decline` - Decline ride
- `POST /rides/{id}/arrived` - Mark arrived
- `POST /rides/{id}/start` - Start ride
- `POST /rides/{id}/complete` - Complete ride
- `POST /rides/{id}/location` - Update location
- `GET /rides/driver/active` - Get active ride
- `GET /rides/driver/history` - Get history

**Lines:** ~650

---

#### 5. **driver-service.yaml** (Driver Service)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/driver-service.yaml`

Driver management and operations:

**Endpoints:**
- `POST /drivers` - Create driver profile
- `GET /drivers/{id}` - Get driver profile
- `PATCH /drivers/{id}` - Update driver
- `GET /drivers/user/{userId}` - Get by user ID
- `PUT /drivers/{id}/vehicle` - Update vehicle
- `PATCH /drivers/{id}/status` - Update online status
- `POST /drivers/{id}/location` - Update location
- `GET /drivers/{id}/location` - Get location
- `PATCH /drivers/{id}/current-ride` - Set current ride
- `GET /drivers/{id}/stats` - Get statistics
- `POST /drivers/{id}/ratings` - Add rating
- `GET /drivers/{id}/earnings` - Get earnings
- `POST /drivers/bulk` - Bulk get drivers

**Lines:** ~550

---

#### 6. **payment-service.yaml** (Payment Service)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/payment-service.yaml`

Multi-provider payment processing:

**Core Endpoints:**
- `GET /payments/providers` - Get enabled providers
- `GET/POST/DELETE /payments/users/{id}/payment-methods` - Manage payment methods
- `POST /payments/checkout-session` - Create checkout
- `POST /payments/payment-intents` - Create payment intent
- `POST /payments/transactions/{id}/capture` - Capture payment
- `POST /payments/transactions/{id}/refund` - Refund payment

**Wallet Endpoints:**
- `GET /payments/wallet/{id}` - Get balance
- `POST /payments/wallet/topup` - Top up wallet

**Subscription Endpoints:**
- `GET /payments/plans` - Get plans
- `GET /payments/subscriptions/{id}` - Get subscription
- `POST /payments/subscriptions/{id}/cancel` - Cancel subscription

**Transaction History:**
- `GET /payments/users/{id}/transactions` - Get history

**Provider-Specific:**
- Stripe setup intent and billing portal
- PayPal order creation and capture
- Flutterwave initialization and banks
- Paystack initialization and account resolution

**In-App Purchases:**
- `POST /payments/iap/validate` - Validate IAP

**Lines:** ~750

---

#### 7. **admin-service.yaml** (Admin Service)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/admin-service.yaml`

Administrative operations:

**Authentication:**
- `POST /admin/auth/login` - Admin login
- `GET /admin/auth/me` - Get current admin

**Dashboard:**
- `GET /admin/dashboard/stats` - Dashboard statistics
- `GET /admin/dashboard/period-stats` - Period statistics

**User Management:**
- `GET /admin/users` - List users
- `GET /admin/users/{id}` - Get user details
- `PATCH /admin/users/{id}/status` - Update status

**Driver Management:**
- `GET /admin/drivers` - List drivers
- `GET /admin/drivers/{id}` - Get driver details
- `POST /admin/drivers/{id}/approve` - Approve driver
- `POST /admin/drivers/{id}/suspend` - Suspend driver

**Ride Management:**
- `GET /admin/rides` - List rides
- `GET /admin/rides/{id}` - Get ride details
- `POST /admin/rides/{id}/cancel` - Cancel ride

**Promotions:**
- `GET/POST /admin/promotions` - Manage promotions
- `PATCH/DELETE /admin/promotions/{id}` - Update/delete

**Support:**
- `GET /admin/tickets` - List tickets
- `GET /admin/tickets/{id}` - Get ticket details
- `POST /admin/tickets/{id}/reply` - Reply to ticket
- `PATCH /admin/tickets/{id}/status` - Update status

**System:**
- `GET /admin/audit-logs` - Get audit logs
- `GET/POST /admin/admins` - Manage admin users

**Lines:** ~650

---

## 📖 Guides and References

#### 8. **README.md** (Main Guide)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/README.md`

Comprehensive API guide including:
- Getting started
- Authentication methods (Email/Password, Phone/OTP, OAuth)
- Rate limiting details
- Error handling and codes
- Webhook setup and verification
- Service overview
- Viewing documentation (Swagger UI, Redoc)
- SDK information
- Support resources

**Lines:** ~450

---

#### 9. **QUICK_REFERENCE.md** (Quick Reference)
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/QUICK_REFERENCE.md`

Quick reference guide with:
- Common endpoints table
- Request examples
- Response format
- HTTP status codes
- Rate limits
- Error codes
- Vehicle types
- Ride statuses
- Payment providers
- Testing credentials
- Useful tools

**Lines:** ~350

---

## 💻 Example Code

### Shell Script Examples

#### 10. **authentication.sh**
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/examples/authentication.sh`

Complete authentication examples:
- User registration
- Email/password login
- Phone/OTP authentication
- OAuth login (Google, Apple, Facebook)
- Token refresh
- Get current user
- Change password
- Password reset flow
- Logout operations

**Lines:** ~250 | **Examples:** 12

---

#### 11. **rides.sh**
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/examples/rides.sh`

Ride service examples:
- Get fare estimate
- Create ride request
- Create scheduled ride
- Get ride details/status/tracking
- Cancel ride
- Rate ride
- Get active ride
- Get ride history
- Driver operations (accept, start, complete)
- Update driver location

**Lines:** ~350 | **Examples:** 19

---

#### 12. **payments.sh**
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/examples/payments.sh`

Payment service examples:
- Get payment providers
- Manage payment methods
- Create checkout session
- Create payment intent
- Capture and refund payments
- Wallet operations
- Subscription management
- Transaction history
- In-app purchase validation
- Provider-specific operations

**Lines:** ~400 | **Examples:** 22

---

#### 13. **users.sh**
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/examples/users.sh`

User service examples:
- Get current user
- Update user profile
- Manage favorite locations
- Manage saved addresses
- Update preferences
- Manage notification settings
- Emergency contacts

**Lines:** ~200 | **Examples:** 13

---

#### 14. **drivers.sh**
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/examples/drivers.sh`

Driver service examples:
- Create driver profile
- Get driver information
- Update driver profile
- Update vehicle information
- Set online/offline status
- Update driver location
- Manage current ride
- Get statistics
- Get earnings
- Bulk operations

**Lines:** ~250 | **Examples:** 15

---

### Collection and Configuration

#### 15. **RideFlow-API.postman_collection.json**
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/examples/RideFlow-API.postman_collection.json`

Complete Postman collection with:
- Pre-configured requests for all services
- Environment variables
- Auto-token management
- Test scripts
- Request examples

**Requests:** 30+ organized by service

---

#### 16. **.env.example**
**Location:** `C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/api/examples/.env.example`

Environment variable template for:
- API configuration
- Authentication tokens
- Test data
- Payment provider tokens
- OAuth tokens
- Test locations
- Admin access

---

## 📊 Statistics

### Documentation Coverage

| Service | Endpoints | Documentation Lines | Examples |
|---------|-----------|-------------------|----------|
| Authentication | 14 | 600 | 12 |
| User | 12 | 550 | 13 |
| Ride | 18 | 650 | 19 |
| Driver | 13 | 550 | 15 |
| Payment | 20+ | 750 | 22 |
| Admin | 25+ | 650 | - |
| **Total** | **100+** | **3,750** | **81** |

### File Statistics

- **YAML Specification Files:** 7 (3,750 lines)
- **Documentation Files:** 2 (800 lines)
- **Shell Script Examples:** 5 (1,450 lines)
- **Postman Collection:** 1 (500 lines)
- **Configuration Files:** 1
- **Total Lines:** 7,500+

## 🚀 How to Use This Documentation

### 1. Browse API Specifications
Start with `README.md` for overview, then explore individual service YAML files.

### 2. Quick Testing
Use the shell script examples in `examples/` directory:
```bash
cd examples
chmod +x *.sh
./authentication.sh
./rides.sh
```

### 3. Import to Tools
- **Swagger UI:** Import any `.yaml` file
- **Postman:** Import `RideFlow-API.postman_collection.json`
- **Redoc:** Use `redoc-cli bundle` on YAML files

### 4. SDK Integration
Refer to `README.md` for SDK installation and usage.

### 5. Quick Reference
Keep `QUICK_REFERENCE.md` handy for common operations.

## 🔗 Related Resources

- **Main Documentation:** C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/docs/
- **Backend Services:** C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/backend/services/
- **Frontend Apps:** C:/Users/kogun/OneDrive/Documents/RideFlow/rideflow/apps/

## 📝 Maintenance

This documentation is version-controlled and should be updated whenever:
- New endpoints are added
- Existing endpoints are modified
- Response formats change
- New error codes are introduced
- Rate limits are adjusted

**Current Version:** 1.0.0
**Last Updated:** December 3, 2024

## 📧 Support

For questions or issues with the API documentation:
- Email: api-support@rideflow.com
- Documentation Issues: Create an issue in the project repository
- Developer Community: Join our Slack channel

---

**Generated:** December 3, 2024
**Total Documentation Size:** 7,500+ lines across 16 files
**API Version:** 1.0.0
