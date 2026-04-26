# RideFlow API - Quick Reference Guide

## Base URL
```
https://api.rideflow.com/api/v1
```

## Authentication

### Get Access Token
```bash
POST /auth/login
{
  "identifier": "user@example.com",
  "password": "password"
}
```

### Use Token
```bash
Authorization: Bearer YOUR_ACCESS_TOKEN
```

## Common Endpoints

### Authentication
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/auth/register` | POST | Register new user |
| `/auth/login` | POST | Login with credentials |
| `/auth/login/phone` | POST | Request OTP |
| `/auth/login/phone/verify` | POST | Verify OTP |
| `/auth/refresh` | POST | Refresh access token |
| `/auth/logout` | POST | Logout current session |
| `/auth/me` | GET | Get current user |

### Rides
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/rides/estimate` | POST | Get fare estimate |
| `/rides` | POST | Create ride request |
| `/rides/:id` | GET | Get ride details |
| `/rides/:id/status` | GET | Get ride status |
| `/rides/:id/tracking` | GET | Real-time tracking |
| `/rides/:id/cancel` | POST | Cancel ride |
| `/rides/:id/rating` | POST | Rate ride |
| `/rides/rider/active` | GET | Get active ride |
| `/rides/rider/history` | GET | Get ride history |

### Driver Operations
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/rides/:id/accept` | POST | Accept ride (driver) |
| `/rides/:id/arrived` | POST | Mark arrived (driver) |
| `/rides/:id/start` | POST | Start ride (driver) |
| `/rides/:id/complete` | POST | Complete ride (driver) |
| `/rides/:id/location` | POST | Update location (driver) |

### Payments
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/payments/providers` | GET | Get enabled providers |
| `/payments/users/:id/payment-methods` | GET | Get payment methods |
| `/payments/users/:id/payment-methods` | POST | Add payment method |
| `/payments/payment-intents` | POST | Create payment |
| `/payments/wallet/:id` | GET | Get wallet balance |
| `/payments/wallet/topup` | POST | Top up wallet |
| `/payments/users/:id/transactions` | GET | Get transaction history |

### Users
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/users/me` | GET | Get current user |
| `/users/:id` | GET | Get user by ID |
| `/users/:id/profile` | PUT | Update profile |
| `/users/:id/favorites` | GET | Get favorites |
| `/users/:id/favorites` | POST | Add favorite |
| `/users/:id/preferences` | GET/PUT | Manage preferences |
| `/users/:id/notifications` | GET/PUT | Manage notifications |

### Drivers
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/drivers` | POST | Create driver profile |
| `/drivers/:id` | GET | Get driver profile |
| `/drivers/:id/vehicle` | PUT | Update vehicle |
| `/drivers/:id/status` | PATCH | Update online status |
| `/drivers/:id/location` | POST | Update location |
| `/drivers/:id/stats` | GET | Get statistics |
| `/drivers/:id/earnings` | GET | Get earnings |

### Admin
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/admin/auth/login` | POST | Admin login |
| `/admin/dashboard/stats` | GET | Dashboard statistics |
| `/admin/users` | GET | List users |
| `/admin/users/:id` | GET | Get user details |
| `/admin/drivers` | GET | List drivers |
| `/admin/drivers/:id/approve` | POST | Approve driver |
| `/admin/rides` | GET | List all rides |
| `/admin/promotions` | GET/POST | Manage promotions |

## Request Examples

### Create Ride
```bash
curl -X POST https://api.rideflow.com/api/v1/rides \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "pickupLocation": {
      "latitude": 40.7128,
      "longitude": -74.0060
    },
    "dropoffLocation": {
      "latitude": 40.7589,
      "longitude": -73.9851
    },
    "vehicleType": "economy"
  }'
```

### Get Ride Status
```bash
curl https://api.rideflow.com/api/v1/rides/RIDE_ID/status \
  -H "Authorization: Bearer TOKEN"
```

### Add Payment Method
```bash
curl -X POST https://api.rideflow.com/api/v1/payments/users/USER_ID/payment-methods \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "provider": "stripe",
    "type": "card",
    "token": "tok_visa"
  }'
```

## Response Format

### Success Response
```json
{
  "success": true,
  "data": {
    // Response data
  }
}
```

### Error Response
```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Error description",
    "details": []
  }
}
```

## HTTP Status Codes

| Code | Meaning |
|------|---------|
| 200 | OK - Request succeeded |
| 201 | Created - Resource created |
| 400 | Bad Request - Invalid parameters |
| 401 | Unauthorized - Authentication required |
| 403 | Forbidden - Insufficient permissions |
| 404 | Not Found - Resource not found |
| 429 | Too Many Requests - Rate limited |
| 500 | Internal Server Error |

## Rate Limits

| Endpoint Type | Limit | Window |
|--------------|-------|--------|
| Standard | 100 requests | 1 minute |
| Authentication | 10 requests | 1 minute |
| OTP | 5 requests | 1 minute |
| Write operations | 50 requests | 1 minute |

## Common Error Codes

| Code | Description |
|------|-------------|
| `UNAUTHORIZED` | Missing or invalid authentication |
| `VALIDATION_ERROR` | Request validation failed |
| `RATE_LIMIT_EXCEEDED` | Too many requests |
| `NOT_FOUND` | Resource not found |
| `INSUFFICIENT_BALANCE` | Wallet balance too low |
| `NO_DRIVERS_AVAILABLE` | No drivers available |

## Vehicle Types

- `economy` - Standard economy vehicles
- `comfort` - Comfortable mid-range vehicles
- `premium` - Premium/luxury vehicles
- `xl` - Large vehicles (6+ passengers)

## Ride Statuses

- `pending` - Waiting for driver
- `accepted` - Driver accepted
- `arrived` - Driver at pickup
- `in_progress` - Ride in progress
- `completed` - Ride completed
- `cancelled` - Ride cancelled

## Payment Providers

- `stripe` - Credit/debit cards (Global)
- `paypal` - PayPal payments (Global)
- `flutterwave` - African payment methods
- `paystack` - African payment methods
- `apple_pay` - Apple Pay
- `google_pay` - Google Pay

## Useful Tools

### HTTPie (Install: `pip install httpie`)
```bash
http POST api.rideflow.com/api/v1/auth/login \
  identifier=user@example.com \
  password=pass123
```

### jq (JSON processor)
```bash
curl ... | jq '.data.rides[] | {id, status}'
```

### Postman Collection
Import: `examples/RideFlow-API.postman_collection.json`

## Testing

### Test Credentials
```
Email: test@example.com
Password: TestPass123!
Phone: +1234567890
OTP: 123456 (test mode)
```

### Test Payment Tokens
```
Stripe: tok_visa, tok_mastercard
PayPal: Use sandbox credentials
```

## Support

- Documentation: https://docs.rideflow.com
- API Status: https://status.rideflow.com
- Support Email: api-support@rideflow.com
- Developer Slack: https://slack.rideflow.com

## SDKs

- JavaScript/TypeScript: `npm install @rideflow/api-client`
- Python: `pip install rideflow-api`
- Ruby: `gem install rideflow`
- PHP: `composer require rideflow/api-client`

---

**Version:** 1.0.0
**Last Updated:** December 2024
