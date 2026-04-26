# Analytics Service - Quick Reference

## All Endpoints at a Glance

### Ride Analytics
```
GET /api/v1/analytics/rides/summary          # Total rides, revenue, averages
GET /api/v1/analytics/rides/by-period        # Time series (hour/day/week/month)
GET /api/v1/analytics/rides/by-region        # Geographic breakdown
GET /api/v1/analytics/rides/peak-hours       # Peak demand analysis
```

### Driver Analytics
```
GET /api/v1/analytics/drivers/performance    # Ratings, acceptance rates, earnings
GET /api/v1/analytics/drivers/earnings       # Earnings distribution
GET /api/v1/analytics/drivers/utilization    # Online vs active time
```

### User Analytics
```
GET /api/v1/analytics/users/growth           # User acquisition trends
GET /api/v1/analytics/users/retention        # Cohort retention
GET /api/v1/analytics/users/activity         # Activity segments
```

### Financial Analytics
```
GET /api/v1/analytics/revenue/summary        # Total revenue breakdown
GET /api/v1/analytics/revenue/by-service     # Revenue by ride type
GET /api/v1/analytics/payouts/summary        # Driver payouts
```

---

## Common Query Parameters

All endpoints support:
- `start_date` (optional) - ISO 8601 format, defaults to 30 days ago
- `end_date` (optional) - ISO 8601 format, defaults to now

Additional parameters:
- `period_type` - For time-series: "hour", "day", "week", "month"
- `limit` - Max results to return (1-1000)
- `min_rides` - Minimum rides filter for drivers
- `cohort_period` - For retention: "week" or "month"
- `retention_periods` - Number of periods to analyze (1-12)

---

## Response Structure

All responses include:
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  // ... endpoint-specific data
}
```

---

## File Structure

```
app/
├── api/
│   ├── routes.py          # Legacy routes
│   └── routes_v1.py       # NEW: All v1 endpoints
├── models/
│   ├── analytics.py       # Existing: Events, metrics
│   ├── rides.py           # NEW: Ride data
│   ├── drivers.py         # NEW: Driver data
│   ├── users.py           # NEW: User data
│   └── payments.py        # NEW: Payment data
├── schemas/
│   ├── analytics.py       # NEW: Base schemas
│   ├── rides.py           # NEW: Ride responses
│   ├── drivers.py         # NEW: Driver responses
│   ├── users.py           # NEW: User responses
│   └── financial.py       # NEW: Financial responses
├── services/
│   ├── ride_analytics_service.py        # NEW: Ride analytics
│   ├── driver_analytics_service.py      # NEW: Driver analytics
│   ├── user_analytics_service.py        # NEW: User analytics
│   └── financial_analytics_service.py   # NEW: Financial analytics
└── main.py               # UPDATED: Added v1 router
```

---

## Example Requests

### Get ride summary for last 7 days
```bash
curl "http://localhost:8000/api/v1/analytics/rides/summary?start_date=2024-01-24&end_date=2024-01-31"
```

### Get daily ride breakdown for January
```bash
curl "http://localhost:8000/api/v1/analytics/rides/by-period?start_date=2024-01-01&end_date=2024-01-31&period_type=day"
```

### Get top 50 drivers by performance
```bash
curl "http://localhost:8000/api/v1/analytics/drivers/performance?limit=50&min_rides=10"
```

### Get user retention analysis
```bash
curl "http://localhost:8000/api/v1/analytics/users/retention?cohort_period=month&retention_periods=6"
```

### Get revenue by service type
```bash
curl "http://localhost:8000/api/v1/analytics/revenue/by-service?start_date=2024-01-01"
```

---

## Key Metrics Returned

### Ride Metrics
- Total rides, completed, cancelled, in-progress
- Completion rate, cancellation rate
- Total revenue, average fare
- Average duration, average distance
- Peak hours, demand multipliers

### Driver Metrics
- Acceptance rate, cancellation rate
- Average rating, total ratings
- Online hours, ride hours, utilization rate
- Total earnings, earnings per hour
- Response time

### User Metrics
- Total users, new users, active users
- Growth rate, retention rate
- Activity segments (highly active, moderate, low, inactive)
- Daily/weekly/monthly active users

### Financial Metrics
- Total revenue, gross revenue, net revenue
- Total fares, tips, fees, refunds
- Platform commission, driver payouts
- Revenue by service type
- Payout distribution

---

## Cache TTLs

- Summary endpoints: 5 minutes (300s)
- Detailed analytics: 5-10 minutes (300-600s)
- Real-time data: 1 minute (60s)

---

## Error Codes

- `200` - Success
- `400` - Bad request (invalid parameters)
- `404` - Not found
- `500` - Internal server error

---

## Database Tables

**New Tables:**
- `rides` - Ride records
- `drivers` - Driver profiles
- `driver_sessions` - Driver online sessions
- `users` - User profiles
- `user_activity` - User activity tracking
- `payments` - Payment transactions
- `driver_payouts` - Payout records

**Existing Tables:**
- `analytics_events` - Raw events
- `daily_metrics` - Daily aggregations
- `hourly_metrics` - Hourly aggregations

---

## Running the Service

```bash
# Install dependencies
pip install -r requirements.txt

# Set environment variables (optional)
export DATABASE_URL="postgresql+asyncpg://user:pass@localhost/rideflow_analytics"
export REDIS_URL="redis://localhost:6379/0"

# Run the service
python -m app.main

# Or with uvicorn directly
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

---

## Testing

Access interactive API documentation:
- Swagger UI: http://localhost:8000/docs
- ReDoc: http://localhost:8000/redoc

Health check:
```bash
curl http://localhost:8000/health
```

---

## Production Checklist

- [ ] Set up proper database (PostgreSQL)
- [ ] Configure Redis for caching
- [ ] Set environment variables in .env
- [ ] Enable authentication/authorization
- [ ] Set up rate limiting
- [ ] Configure CORS properly
- [ ] Set up monitoring and logging
- [ ] Run database migrations
- [ ] Load test the endpoints
- [ ] Set up backup and recovery
- [ ] Configure SSL/TLS
- [ ] Set up CI/CD pipeline

---

## Support

For detailed documentation, see:
- `ANALYTICS_API.md` - Complete API documentation
- `IMPLEMENTATION_SUMMARY.md` - Implementation details
- FastAPI docs: http://localhost:8000/docs
