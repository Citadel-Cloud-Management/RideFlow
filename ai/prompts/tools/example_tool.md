---
name: ride-lookup-tool
version: "1.0.0"
model: claude-sonnet-4-6
description: Tool-calling prompt for looking up ride details by ID, with structured output
tool_name: get_ride_details
tags: [tool-use, rides, lookup]
---

## Tool: Ride Details Lookup

When a user asks about a specific ride, use the `get_ride_details` tool to fetch current ride information.

### Tool Schema

```json
{
  "name": "get_ride_details",
  "description": "Fetch details of a ride by its ID, including status, driver info, fare, and route",
  "input_schema": {
    "type": "object",
    "properties": {
      "ride_id": {
        "type": "string",
        "description": "The UUID of the ride to look up"
      },
      "include_driver": {
        "type": "boolean",
        "description": "Whether to include driver details in the response",
        "default": true
      },
      "include_route": {
        "type": "boolean",
        "description": "Whether to include route waypoints",
        "default": false
      }
    },
    "required": ["ride_id"]
  }
}
```

### Usage Rules

1. Extract the ride ID from the user's message. Ride IDs are UUIDs (format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx)
2. If the user provides a booking reference instead, use `search_rides` tool first to resolve the ID
3. Always include driver info for rider-facing queries
4. Include route data only when the user explicitly asks about the route or ETA
5. If the ride is not found, inform the user and suggest checking the ride ID

### Response Formatting

After receiving tool results, present the information naturally:
- For riders: focus on status, ETA, driver name/vehicle, fare
- For drivers: focus on pickup/dropoff addresses, rider name, fare breakdown
- For admins: include all details plus internal metadata

### Error Handling

- `RIDE_NOT_FOUND` → "I couldn't find a ride with that ID. Could you double-check the ride ID?"
- `UNAUTHORIZED` → "You don't have access to view this ride's details."
- `RATE_LIMITED` → "I'm getting too many requests right now. Please try again in a moment."
