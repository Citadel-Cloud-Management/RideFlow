# Safety Service API Reference (v2.0)

## Base URL
- Legacy: `http://localhost:3017/safety`
- Enhanced: `http://localhost:3017/api/v2/safety`

## Authentication
All endpoints (except public trip tracking) require authentication headers:
```
x-user-id: <user_uuid>
x-user-type: RIDER | DRIVER | ADMIN
```

---

## SOS Endpoints

### Trigger SOS Alert
**POST** `/api/v2/safety/sos`

Triggers an emergency alert with full escalation workflow.

**Headers:**
- `x-user-id`: Required
- `x-user-type`: Required

**Body:**
```json
{
  "latitude": 6.5244,
  "longitude": 3.3792,
  "address": "Victoria Island, Lagos",
  "rideId": "ride_uuid",
  "alertType": "EMERGENCY",
  "audioRecordingUrl": "https://...",
  "videoRecordingUrl": "https://...",
  "triggerRecording": true
}
```

**Alert Types:**
- `EMERGENCY` - General emergency
- `ACCIDENT` - Traffic accident
- `HARASSMENT` - Harassment incident
- `THREAT` - Active threat
- `MEDICAL` - Medical emergency
- `VEHICLE_ISSUE` - Vehicle breakdown
- `OTHER` - Other emergency

**Response:**
```json
{
  "success": true,
  "message": "SOS alert triggered. Emergency services have been notified.",
  "data": {
    "id": "alert_uuid",
    "userId": "user_uuid",
    "userType": "RIDER",
    "status": "ACTIVE",
    "priority": "CRITICAL",
    "contactsNotified": 2,
    "securityDispatched": true,
    "trackingEnabled": true,
    "createdAt": "2024-01-01T12:00:00Z"
  }
}
```

**Rate Limit:** 5 requests per 5 minutes (flags but allows on 6th+)

---

### Update SOS Location
**PUT** `/api/v2/safety/sos/:alertId/location`

Updates real-time location during active SOS.

**Body:**
```json
{
  "latitude": 6.5245,
  "longitude": 3.3793,
  "accuracy": 10
}
```

**Response:**
```json
{
  "success": true,
  "message": "Location updated"
}
```

**Note:** Location is cached for 1 minute and appended to history (last 100 locations).

---

### Get SOS Location History
**GET** `/api/v2/safety/sos/:alertId/location-history`

Retrieves breadcrumb trail of locations during SOS.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "lat": 6.5244,
      "lng": 3.3792,
      "accuracy": 10,
      "timestamp": "2024-01-01T12:00:00Z"
    },
    {
      "lat": 6.5245,
      "lng": 3.3793,
      "accuracy": 12,
      "timestamp": "2024-01-01T12:00:05Z"
    }
  ]
}
```

---

### Get Emergency Response Status
**GET** `/api/v2/safety/sos/:alertId/response`

Gets complete emergency response tracking.

**Response:**
```json
{
  "success": true,
  "data": {
    "alert": {
      "id": "alert_uuid",
      "status": "ACKNOWLEDGED",
      "priority": "CRITICAL"
    },
    "responses": [
      {
        "id": "resp_1",
        "responderType": "EMERGENCY_CONTACT",
        "status": "NOTIFIED",
        "createdAt": "2024-01-01T12:00:00Z"
      },
      {
        "id": "resp_2",
        "responderType": "SECURITY_TEAM",
        "status": "EN_ROUTE",
        "estimatedArrivalTime": "2024-01-01T12:15:00Z"
      }
    ],
    "timeline": [
      {
        "timestamp": "2024-01-01T12:00:00Z",
        "action": "SOS_TRIGGERED",
        "performedBy": "System"
      },
      {
        "timestamp": "2024-01-01T12:00:02Z",
        "action": "EMERGENCY_CONTACT_NOTIFIED",
        "performedBy": "contact_uuid"
      }
    ],
    "status": "ACKNOWLEDGED"
  }
}
```

---

### Acknowledge SOS (Admin)
**POST** `/api/v2/safety/sos/:alertId/acknowledge`

**Admin Only**

**Body:**
```json
{
  "responderId": "agent_uuid",
  "responderType": "SUPPORT"
}
```

---

### Resolve SOS (Admin)
**POST** `/api/v2/safety/sos/:alertId/resolve`

**Admin Only**

**Body:**
```json
{
  "notes": "Resolved successfully",
  "falseAlarm": false,
  "responderId": "agent_uuid"
}
```

---

### Escalate SOS (Admin)
**POST** `/api/v2/safety/sos/:alertId/escalate`

**Admin Only**

**Body:**
```json
{
  "reason": "No response from security team"
}
```

---

### Get Active Alerts (Admin)
**GET** `/api/v2/safety/sos/active`

**Admin Only**

Returns all active SOS alerts.

---

## Trip Sharing Endpoints

### Create Trip Share
**POST** `/api/v2/safety/trip-share`

Share trip with multiple recipients via SMS/Email/WhatsApp.

**Body:**
```json
{
  "rideId": "ride_uuid",
  "recipients": [
    {
      "name": "John Doe",
      "phone": "+2348012345678",
      "email": "john@example.com"
    },
    {
      "name": "Jane Doe",
      "phone": "+2348087654321"
    }
  ],
  "shareLocation": true,
  "shareETA": true,
  "shareDriverInfo": true,
  "shareVehicleInfo": true,
  "expiresInHours": 4,
  "sendSMS": true,
  "sendEmail": true,
  "sendWhatsApp": false
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "share_uuid",
    "shareCode": "ABC123DEF456",
    "shareUrl": "https://rideflow.com/track/ABC123DEF456",
    "expiresAt": "2024-01-01T16:00:00Z",
    "recipients": [...]
  }
}
```

**Rate Limit:** 5 requests per minute

---

### Update Trip ETA
**PUT** `/api/v2/safety/trip-share/:shareCode/eta`

Update ETA and notify recipients.

**Body:**
```json
{
  "minutes": 15,
  "arrivalTime": "2024-01-01T12:15:00Z"
}
```

---

### Track Shared Trip (Public)
**GET** `/api/v2/safety/trip-share/:shareCode`

**Public endpoint** - No authentication required.

**Response:**
```json
{
  "success": true,
  "data": {
    "shareCode": "ABC123DEF456",
    "currentLocation": {
      "lat": 6.5244,
      "lng": 3.3792
    },
    "eta": {
      "minutes": 15,
      "arrivalTime": "2024-01-01T12:15:00Z"
    },
    "driver": {
      "name": "Driver Name",
      "rating": 4.8
    },
    "vehicle": {
      "make": "Toyota",
      "model": "Camry",
      "color": "Black",
      "plate": "ABC-123"
    }
  }
}
```

**Rate Limit:** 30 requests per minute (IP-based)

---

### Stop Trip Sharing
**DELETE** `/api/v2/safety/trip-share/:shareId`

Deactivates trip sharing before expiration.

---

## Emergency Contacts Endpoints

### Add Emergency Contact
**POST** `/api/v2/safety/emergency-contacts`

**Body:**
```json
{
  "name": "John Doe",
  "phone": "+2348012345678",
  "email": "john@example.com",
  "relationship": "Brother",
  "isPrimary": true,
  "notifyOnSOS": true,
  "notifyOnTripStart": false
}
```

---

### Get Emergency Contacts
**GET** `/api/v2/safety/emergency-contacts`

Returns all emergency contacts for authenticated user.

---

### Remove Emergency Contact
**DELETE** `/api/v2/safety/emergency-contacts/:contactId`

---

## Safety Score Endpoints

### Get Safety Score
**GET** `/api/v2/safety/score`

**Response:**
```json
{
  "success": true,
  "data": {
    "userId": "user_uuid",
    "userType": "DRIVER",
    "overallScore": 87.5,
    "drivingScore": 90,
    "ratingScore": 85,
    "incidentScore": 95,
    "verificationScore": 100,
    "incidentCount": 1,
    "sosCount": 0,
    "complimentCount": 5,
    "lastCalculated": "2024-01-01T12:00:00Z"
  }
}
```

---

### Calculate Safety Score
**POST** `/api/v2/safety/score/calculate`

Recalculates safety score based on latest data.

**Response:**
```json
{
  "success": true,
  "data": {
    "score": 87.5,
    "userType": "DRIVER"
  }
}
```

---

### Check Trip Risk
**GET** `/api/v2/safety/trip/:rideId/risk-check`

**Query Params:**
- `driverId`: Driver UUID
- `riderId`: Rider UUID

**Response:**
```json
{
  "success": true,
  "data": {
    "isHighRisk": false
  }
}
```

**High Risk Criteria:**
- Driver safety score < 50
- Rider safety score < 50
- Recent incidents

---

## Incident Reporting Endpoints

### Report Incident
**POST** `/api/v2/safety/incidents`

**Body:**
```json
{
  "rideId": "ride_uuid",
  "reportedUserId": "user_uuid",
  "reportedUserType": "DRIVER",
  "incidentType": "UNSAFE_DRIVING",
  "severity": "MEDIUM",
  "description": "Driver was speeding and ignoring traffic signals",
  "location": "Victoria Island",
  "latitude": 6.5244,
  "longitude": 3.3792,
  "photoUrls": ["https://...", "https://..."],
  "audioUrl": "https://...",
  "videoUrl": "https://..."
}
```

**Incident Types:**
- `HARASSMENT`
- `ASSAULT`
- `THEFT`
- `ACCIDENT`
- `UNSAFE_DRIVING`
- `INTOXICATION`
- `FRAUD`
- `PROPERTY_DAMAGE`
- `DISCRIMINATION`
- `OTHER`

**Severity Levels:**
- `LOW`
- `MEDIUM`
- `HIGH`
- `CRITICAL`

**Rate Limit:** 10 requests per hour

---

### Get User Incidents
**GET** `/api/v2/safety/incidents`

Returns incidents reported by or against authenticated user.

---

### Update Incident Status (Admin)
**PUT** `/api/v2/safety/incidents/:incidentId/status`

**Admin Only**

**Body:**
```json
{
  "status": "RESOLVED",
  "assignedTo": "agent_uuid",
  "resolution": "Driver suspended for 7 days",
  "driverSuspended": true,
  "compensationAmount": 5000
}
```

---

## Driver Verification Endpoints

### Initiate Verification
**POST** `/api/v2/safety/verification/initiate`

Starts driver verification process.

**Rate Limit:** 10 requests per minute

---

### Get Verification Status
**GET** `/api/v2/safety/verification/status`

Returns current verification status for driver.

---

### Update Verification (Admin)
**PUT** `/api/v2/safety/verification/update`

**Admin Only**

**Body:**
```json
{
  "driverId": "driver_uuid",
  "licenseVerified": true,
  "licenseNumber": "ABC123456",
  "licenseExpiry": "2026-12-31",
  "backgroundCheckStatus": "VERIFIED",
  "criminalRecordClear": true,
  "photoMatchScore": 0.95
}
```

---

## Safety Zones Endpoints

### Check Safety Zone
**GET** `/api/v2/safety/zones/check?lat=6.5244&lng=3.3792`

**Public**

Checks if location is in a safety zone.

**Response:**
```json
{
  "success": true,
  "data": {
    "inZone": true,
    "zone": {
      "id": "zone_uuid",
      "name": "High Crime Area",
      "zoneType": "HIGH_RISK",
      "alertOnEntry": true
    }
  }
}
```

---

### Get Nearby Zones
**GET** `/api/v2/safety/zones/nearby?lat=6.5244&lng=3.3792&radius=5`

**Public**

Returns safety zones within radius (default 5km).

---

## Kafka Events

All major actions publish Kafka events:

### Topics:
- `safety.sos.triggered`
- `safety.sos.acknowledged`
- `safety.sos.resolved`
- `safety.sos.escalated`
- `safety.sos.location_update`
- `safety.incident.reported`
- `safety.trip.shared`
- `safety.score.updated`

### Event Format:
```json
{
  "alertId": "uuid",
  "userId": "uuid",
  "userType": "RIDER",
  "timestamp": "2024-01-01T12:00:00Z",
  "service": "safety-service",
  ...eventSpecificData
}
```

---

## Error Responses

### 400 Bad Request
```json
{
  "success": false,
  "error": "Validation error",
  "details": [...]
}
```

### 401 Unauthorized
```json
{
  "success": false,
  "error": "Unauthorized",
  "message": "Authentication required"
}
```

### 403 Forbidden
```json
{
  "success": false,
  "error": "Forbidden",
  "message": "Admin access required"
}
```

### 429 Too Many Requests
```json
{
  "success": false,
  "error": "Too many requests",
  "message": "Rate limit exceeded. Please try again later.",
  "retryAfter": 45
}
```

### 500 Internal Server Error
```json
{
  "success": false,
  "error": "Internal server error"
}
```

---

## Rate Limits Summary

| Endpoint | Limit | Window |
|----------|-------|--------|
| SOS Trigger | 5 requests | 5 minutes |
| Incident Report | 10 requests | 1 hour |
| Trip Share | 5 requests | 1 minute |
| Verification | 10 requests | 1 minute |
| General API | 60 requests | 1 minute |
| Public Trip Track | 30 requests | 1 minute (IP) |

**Note:** SOS rate limiting is lenient to allow genuine emergencies. After 5 requests in 5 minutes, user is flagged but not blocked.

---

## Testing Examples

### cURL Examples

**Trigger SOS:**
```bash
curl -X POST http://localhost:3017/api/v2/safety/sos \
  -H "x-user-id: user123" \
  -H "x-user-type: RIDER" \
  -H "Content-Type: application/json" \
  -d '{
    "latitude": 6.5244,
    "longitude": 3.3792,
    "address": "Victoria Island",
    "alertType": "EMERGENCY"
  }'
```

**Create Trip Share:**
```bash
curl -X POST http://localhost:3017/api/v2/safety/trip-share \
  -H "x-user-id: user123" \
  -H "x-user-type: RIDER" \
  -H "Content-Type: application/json" \
  -d '{
    "rideId": "ride123",
    "recipients": [
      {
        "name": "John Doe",
        "phone": "+2348012345678"
      }
    ],
    "sendSMS": true
  }'
```

**Track Trip (Public):**
```bash
curl http://localhost:3017/api/v2/safety/trip-share/ABC123DEF456
```

---

## Environment Setup

Required environment variables:
```env
PORT=3017
APP_URL=https://rideflow.com
DATABASE_URL=postgresql://...
REDIS_URL=redis://localhost:6379
KAFKA_BROKERS=localhost:9092
TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...
TWILIO_PHONE_NUMBER=...
JWT_SECRET=...
```

---

## Support

For issues or questions, check:
1. Service logs: `console.log` statements throughout
2. Redis keys: `sos:*`, `trip:*`, `ratelimit:*`
3. Kafka topics: All events published
4. Database: Prisma logs in development mode
