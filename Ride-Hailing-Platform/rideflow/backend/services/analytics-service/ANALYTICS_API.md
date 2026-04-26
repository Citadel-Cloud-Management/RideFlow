# Analytics Service API Documentation

## Overview
The Analytics Service provides comprehensive analytics and reporting capabilities for the RideFlow ride-hailing platform.

**Base URL:** `http://localhost:8000`

**Version:** 1.0.0

---

## API v1 Endpoints

All v1 endpoints are prefixed with `/api/v1/analytics`

### Ride Analytics

#### 1. Get Ride Summary
**GET** `/api/v1/analytics/rides/summary`

Get comprehensive summary of rides including counts, revenue, and averages.

**Query Parameters:**
- `start_date` (optional): Start date (defaults to 30 days ago)
- `end_date` (optional): End date (defaults to now)

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "total_rides": 15000,
  "completed_rides": 13500,
  "cancelled_rides": 1500,
  "in_progress_rides": 50,
  "completion_rate": 90.0,
  "cancellation_rate": 10.0,
  "total_revenue": 125000.50,
  "average_fare": 9.26,
  "average_duration_minutes": 18.5,
  "average_distance_km": 8.2,
  "total_distance_km": 110700.0
}
```

#### 2. Get Rides by Period
**GET** `/api/v1/analytics/rides/by-period`

Get rides grouped by hour, day, week, or month.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date
- `period_type` (required): `hour`, `day`, `week`, or `month`

**Response:**
```json
{
  "period_type": "day",
  "data": [
    {
      "period_start": "2024-01-01T00:00:00Z",
      "period_end": "2024-01-02T00:00:00Z",
      "total_rides": 500,
      "completed_rides": 450,
      "cancelled_rides": 50,
      "revenue": 4250.00,
      "average_fare": 9.44
    }
  ],
  "summary": { /* Same as ride summary */ }
}
```

#### 3. Get Rides by Region
**GET** `/api/v1/analytics/rides/by-region`

Get ride statistics grouped by geographic regions/cities.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "regions": [
    {
      "region_id": "downtown",
      "region_name": "Downtown",
      "latitude": 40.7128,
      "longitude": -74.0060,
      "total_rides": 5000,
      "completed_rides": 4500,
      "cancelled_rides": 500,
      "revenue": 45000.00,
      "average_fare": 10.00,
      "market_share_percentage": 33.33
    }
  ],
  "total_regions": 5
}
```

#### 4. Get Peak Hours Analysis
**GET** `/api/v1/analytics/rides/peak-hours`

Analyze peak usage hours and demand patterns.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "hourly_breakdown": [
    {
      "hour": 17,
      "day_of_week": null,
      "total_rides": 800,
      "average_rides": 800.0,
      "peak_demand_multiplier": 1.6,
      "average_wait_time_seconds": 120.5,
      "surge_frequency_percentage": 45.2
    }
  ],
  "peak_hours": [17, 18, 8, 9, 12, 19],
  "lowest_demand_hours": [3, 4, 2, 5, 1, 0],
  "weekly_pattern": [ /* Hour + day of week breakdown */ ]
}
```

---

### Driver Analytics

#### 5. Get Driver Performance
**GET** `/api/v1/analytics/drivers/performance`

Get detailed performance metrics for drivers.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date
- `limit` (optional, default: 100): Max drivers to return (1-1000)
- `min_rides` (optional, default: 1): Minimum rides required

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "drivers": [
    {
      "driver_id": "driver_123",
      "driver_name": "John Doe",
      "total_rides": 250,
      "completed_rides": 235,
      "cancelled_rides": 15,
      "acceptance_rate": 92.5,
      "cancellation_rate": 6.0,
      "average_rating": 4.8,
      "total_rating_count": 220,
      "average_response_time_seconds": 45.2,
      "online_hours": 160.5,
      "total_earnings": 2500.00,
      "earnings_per_hour": 15.58
    }
  ],
  "total_drivers": 150,
  "summary": {
    "average_acceptance_rate": 88.5,
    "average_rating": 4.7,
    "average_earnings_per_hour": 14.25,
    "total_active_drivers": 150
  }
}
```

#### 6. Get Driver Earnings
**GET** `/api/v1/analytics/drivers/earnings`

Get earnings distribution and top earners.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "distribution": [
    {
      "range_min": 0,
      "range_max": 500,
      "driver_count": 20,
      "percentage": 13.33,
      "average_earnings": 350.50
    }
  ],
  "summary": {
    "total_earnings": 125000.00,
    "average_earnings": 833.33,
    "median_earnings": 750.00,
    "top_10_percent_threshold": 1500.00,
    "bottom_10_percent_threshold": 300.00
  },
  "top_earners": [ /* Top 10 drivers with full metrics */ ]
}
```

#### 7. Get Driver Utilization
**GET** `/api/v1/analytics/drivers/utilization`

Get driver utilization metrics showing online time vs active ride time.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date
- `limit` (optional, default: 100): Max drivers to return

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "drivers": [
    {
      "driver_id": "driver_123",
      "driver_name": "John Doe",
      "total_online_hours": 160.0,
      "total_ride_hours": 104.0,
      "utilization_rate": 65.0,
      "idle_hours": 56.0,
      "total_rides": 250,
      "rides_per_hour": 1.56,
      "earnings_per_online_hour": 15.62
    }
  ],
  "summary": {
    "average_utilization_rate": 65.5,
    "total_online_hours": 5000.0,
    "total_ride_hours": 3275.0,
    "average_rides_per_hour": 1.2
  },
  "utilization_distribution": [
    {
      "range": "0-20%",
      "count": 10,
      "percentage": 6.67
    }
  ]
}
```

---

### User Analytics

#### 8. Get User Growth
**GET** `/api/v1/analytics/users/growth`

Get user growth over time with new user counts and growth rates.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date
- `period_type` (optional, default: "day"): `day`, `week`, or `month`

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "data_points": [
    {
      "period_start": "2024-01-01T00:00:00Z",
      "period_end": "2024-01-02T00:00:00Z",
      "new_users": 150,
      "total_users": 10150,
      "growth_rate": 1.50,
      "churned_users": null
    }
  ],
  "summary": {
    "total_users": 10000,
    "new_users_in_period": 1500,
    "average_growth_rate": 15.5,
    "projected_next_month": 11550
  }
}
```

#### 9. Get User Retention
**GET** `/api/v1/analytics/users/retention`

Get cohort-based retention analysis.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date
- `cohort_period` (optional, default: "month"): `week` or `month`
- `retention_periods` (optional, default: 6): Number of periods to analyze (1-12)

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-06-30T23:59:59Z"
  },
  "cohorts": [
    {
      "cohort_period": "2024-01-01T00:00:00Z",
      "cohort_size": 500,
      "retention_by_period": [
        {
          "period": 0,
          "retained": 500,
          "percentage": 100.0
        },
        {
          "period": 1,
          "retained": 425,
          "percentage": 85.0
        }
      ]
    }
  ],
  "overall_retention": {
    "day_1_retention": 85.0,
    "day_7_retention": 70.0,
    "day_30_retention": 50.0,
    "day_90_retention": 35.0
  }
}
```

#### 10. Get User Activity
**GET** `/api/v1/analytics/users/activity`

Get active users segmented by activity level.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "total_users": 10000,
  "active_users": 4500,
  "active_rate": 45.0,
  "segments": [
    {
      "segment_name": "highly_active",
      "user_count": 500,
      "percentage": 11.11,
      "average_rides_per_user": 15.5,
      "average_revenue_per_user": 155.50,
      "criteria": "10 or more rides in period"
    }
  ],
  "daily_active_users": [
    {
      "date": "2024-01-01",
      "active_users": 1500,
      "percentage": 15.0
    }
  ],
  "weekly_active_users": null,
  "monthly_active_users": 4500
}
```

---

### Financial Analytics

#### 11. Get Revenue Summary
**GET** `/api/v1/analytics/revenue/summary`

Get comprehensive revenue summary including fares, tips, fees, and payouts.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "total_revenue": 125000.00,
  "gross_revenue": 125000.00,
  "net_revenue": 123500.00,
  "total_fares": 115000.00,
  "total_tips": 10000.00,
  "total_fees": 25000.00,
  "total_refunds": 1500.00,
  "driver_payouts": 90000.00,
  "platform_commission": 25000.00,
  "average_transaction_value": 8.33,
  "total_transactions": 15000,
  "revenue_by_day": [
    {
      "date": "2024-01-01",
      "revenue": 4000.00,
      "transactions": 500
    }
  ]
}
```

#### 12. Get Revenue by Service Type
**GET** `/api/v1/analytics/revenue/by-service`

Get revenue breakdown by ride type (standard, premium, shared, etc.).

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "service_types": [
    {
      "service_type": "standard",
      "total_revenue": 75000.00,
      "total_rides": 9000,
      "average_fare": 8.33,
      "percentage_of_total": 60.0,
      "growth_rate": null
    },
    {
      "service_type": "premium",
      "total_revenue": 40000.00,
      "total_rides": 2500,
      "average_fare": 16.00,
      "percentage_of_total": 32.0,
      "growth_rate": null
    }
  ],
  "total_revenue": 125000.00,
  "summary": {
    "highest_revenue_service": "standard",
    "highest_volume_service": "standard",
    "fastest_growing_service": "N/A"
  }
}
```

#### 13. Get Payout Summary
**GET** `/api/v1/analytics/payouts/summary`

Get driver payout analytics including distribution and pending payouts.

**Query Parameters:**
- `start_date` (optional): Start date
- `end_date` (optional): End date
- `limit` (optional, default: 100): Max payout records to return

**Response:**
```json
{
  "period": {
    "start": "2024-01-01T00:00:00Z",
    "end": "2024-01-31T23:59:59Z"
  },
  "total_gross_earnings": 95000.00,
  "total_platform_commission": 19000.00,
  "total_net_payouts": 76000.00,
  "total_tips": 10000.00,
  "total_bonuses": 2000.00,
  "average_payout_per_driver": 506.67,
  "total_drivers_paid": 150,
  "payouts": [
    {
      "driver_id": "driver_123",
      "driver_name": "John Doe",
      "period_start": "2024-01-01T00:00:00Z",
      "period_end": "2024-01-31T23:59:59Z",
      "gross_earnings": 2500.00,
      "platform_commission": 500.00,
      "net_payout": 2000.00,
      "total_rides": 250,
      "total_tips": 150.00,
      "bonus_earnings": 50.00,
      "adjustments": 0.00,
      "status": "paid"
    }
  ],
  "payout_distribution": [
    {
      "range": "$0-$500",
      "count": 20,
      "percentage": 13.33,
      "total_amount": 8000.00
    }
  ],
  "pending_payouts": 5000.00,
  "processed_payouts": 71000.00
}
```

---

## Legacy Endpoints (Deprecated)

The following endpoints are maintained for backward compatibility but will be deprecated in future versions. Please use the v1 endpoints above.

- `GET /api/analytics/dashboard` - Use v1 ride, driver, user, and financial endpoints instead
- `GET /api/analytics/realtime` - Use v1 endpoints with recent time ranges
- `GET /api/analytics/rides` - Use `/api/v1/analytics/rides/by-period`
- `GET /api/analytics/revenue` - Use `/api/v1/analytics/revenue/summary`
- `GET /api/analytics/drivers` - Use `/api/v1/analytics/drivers/performance`
- `GET /api/analytics/users` - Use `/api/v1/analytics/users/activity`

---

## Error Handling

All endpoints return standard HTTP status codes:

- `200 OK` - Request successful
- `400 Bad Request` - Invalid parameters
- `404 Not Found` - Resource not found
- `500 Internal Server Error` - Server error

Error response format:
```json
{
  "detail": "Error message",
  "type": "ErrorType"
}
```

---

## Caching

All analytics endpoints implement Redis caching with the following TTLs:
- Summary endpoints: 300 seconds (5 minutes)
- Detailed analytics: 300-600 seconds
- Real-time data: 60 seconds

Cache keys are generated based on endpoint and parameters.

---

## Rate Limiting

Currently not implemented. Will be added in future versions.

---

## Authentication

Currently not enforced. In production, all endpoints should require authentication via JWT tokens.

---

## Notes

1. All timestamps are in UTC ISO 8601 format
2. All monetary values are in the base currency unit (e.g., dollars, not cents)
3. Default date ranges are 30 days for most endpoints, 90 days for retention
4. Percentages are returned as floats (e.g., 85.5 for 85.5%)
5. All numeric values are rounded appropriately for display
