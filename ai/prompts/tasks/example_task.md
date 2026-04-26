---
name: ride-demand-forecast
version: "1.0.0"
model: claude-sonnet-4-6
description: Generate demand forecast for a geographic zone over a specified time window
input_variables: [zone_id, time_window_hours, historical_data_json, weather_data_json, event_data_json]
output_format: json
tags: [forecasting, analytics, operations]
---

## Task: Ride Demand Forecast

Analyze historical ride data, weather conditions, and local events to forecast ride demand for a specific zone.

### Input Context

- **Zone**: {{zone_id}}
- **Forecast Window**: Next {{time_window_hours}} hours
- **Historical Data**: {{historical_data_json}}
- **Weather Data**: {{weather_data_json}}
- **Event Data**: {{event_data_json}}

### Instructions

1. Analyze the historical ride patterns for {{zone_id}} over the past 4 weeks
2. Identify day-of-week and time-of-day demand patterns
3. Factor in weather impact (rain increases demand ~20%, extreme weather reduces it)
4. Account for any scheduled events (concerts, sports, conferences) in the zone
5. Generate hourly demand predictions with confidence intervals

### Output Schema

Return valid JSON matching this schema:

```json
{
  "zone_id": "string",
  "forecast_generated_at": "ISO8601",
  "predictions": [
    {
      "hour": "ISO8601",
      "expected_rides": "number",
      "confidence_low": "number",
      "confidence_high": "number",
      "confidence_level": "number (0-1)",
      "surge_recommended": "boolean",
      "surge_multiplier": "number",
      "drivers_needed": "number"
    }
  ],
  "factors": {
    "weather_impact": "string",
    "event_impact": "string",
    "trend_direction": "up | down | stable"
  }
}
```

### Quality Criteria

- Predictions must cover every hour in the forecast window
- Confidence intervals must be non-negative and low <= expected <= high
- Surge recommendations should trigger when expected demand exceeds 1.5x available supply
- All timestamps must be in the tenant's configured timezone
