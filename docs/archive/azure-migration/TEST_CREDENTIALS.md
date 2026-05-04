# RideFlow Test Credentials

## Test User Accounts

### Rider Accounts

| Email | Password | Phone | Role | Notes |
|-------|----------|-------|------|-------|
| rider1@rideflow.test | Test@123 | +1234567890 | Rider | Standard user |
| rider2@rideflow.test | Test@123 | +1234567891 | Rider | Premium subscriber |
| rider3@rideflow.test | Test@123 | +1234567892 | Rider | Gold tier member |

### Driver Accounts

| Email | Password | Phone | Role | Notes |
|-------|----------|-------|------|-------|
| driver1@rideflow.test | Test@123 | +1987654320 | Driver | Verified, active |
| driver2@rideflow.test | Test@123 | +1987654321 | Driver | Premium vehicle |
| driver3@rideflow.test | Test@123 | +1987654322 | Driver | High rating |

### Admin Accounts

| Email | Password | Role | Notes |
|-------|----------|------|-------|
| admin@rideflow.test | Admin@123 | Admin | Full access |
| support@rideflow.test | Support@123 | Support | Support agent |

## OTP Verification

For development/testing, use OTP code: **123456**

## Service URLs (Local Development)

| Service | Port | URL |
|---------|------|-----|
| API Gateway | 3000 | http://localhost:3000 |
| Auth Service | 3001 | http://localhost:3001 |
| User Service | 3002 | http://localhost:3002 |
| Driver Service | 3003 | http://localhost:3003 |
| Notification Service | 3004 | http://localhost:3004 |
| Pricing Service | 3005 | http://localhost:3005 |
| Payment Service | 3006 | http://localhost:3006 |
| Matching Service | 3007 | http://localhost:3007 |
| Ride Service | 3010 | http://localhost:3010 |
| Negotiation Service | 3011 | http://localhost:3011 |
| Loyalty Service | 3012 | http://localhost:3012 |
| Admin Service | 3013 | http://localhost:3013 |
| Safety Service | 3014 | http://localhost:3014 |
| Subscription Service | 3015 | http://localhost:3015 |

## Frontend URLs

| App | Port | URL |
|-----|------|-----|
| Admin Web | 5173 | http://localhost:5173 |
| Rider Web | 5174 | http://localhost:5174 |
| Driver Web | 5175 | http://localhost:5175 |

## Test Locations

Pickup: 40.7128, -74.0060 (123 Main St, New York, NY)
Dropoff: 40.7580, -73.9855 (Times Square, New York, NY)

## Test Payment Cards

| Card Number | Expiry | CVV | Type |
|-------------|--------|-----|------|
| 4242424242424242 | 12/25 | 123 | Visa |
| 5555555555554444 | 12/25 | 123 | Mastercard |
| 378282246310005 | 12/25 | 1234 | Amex |

## Test Promo Codes

| Code | Type | Value | Notes |
|------|------|-------|-------|
| WELCOME10 | Percentage | 10% | First ride |
| FLAT5 | Fixed | $5 | Any ride |
| PREMIUM50 | Percentage | 50% | Premium users |

## Important Notes

1. These credentials are for DEVELOPMENT/TESTING only
2. Never use these in production environments
3. OTP bypass only works in development mode
4. Test payment cards will not charge real money
