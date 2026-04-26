#!/bin/bash

# RideFlow API - Ride Service Examples
# These examples demonstrate ride booking and management

BASE_URL="https://api.rideflow.com/api/v1"
ACCESS_TOKEN="your_access_token_here"

echo "=========================================="
echo "RideFlow API - Ride Service Examples"
echo "=========================================="

# ===========================================
# 1. Get Fare Estimate
# ===========================================
echo -e "\n1. Get Fare Estimate"
curl -X POST "$BASE_URL/rides/estimate" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "pickupLocation": {
      "latitude": 40.7128,
      "longitude": -74.0060,
      "address": "123 Main St, New York, NY 10001"
    },
    "dropoffLocation": {
      "latitude": 40.7589,
      "longitude": -73.9851,
      "address": "456 Broadway, New York, NY 10013"
    },
    "vehicleType": "economy"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/estimate" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   pickupLocation:='{"latitude": 40.7128, "longitude": -74.0060, "address": "123 Main St, New York, NY 10001"}' \
#   dropoffLocation:='{"latitude": 40.7589, "longitude": -73.9851, "address": "456 Broadway, New York, NY 10013"}' \
#   vehicleType="economy"

# ===========================================
# 2. Create Ride Request
# ===========================================
echo -e "\n2. Create Ride Request"
RIDE_RESPONSE=$(curl -s -X POST "$BASE_URL/rides" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "pickupLocation": {
      "latitude": 40.7128,
      "longitude": -74.0060,
      "address": "123 Main St, New York, NY 10001"
    },
    "dropoffLocation": {
      "latitude": 40.7589,
      "longitude": -73.9851,
      "address": "456 Broadway, New York, NY 10013"
    },
    "vehicleType": "economy",
    "passengers": 2,
    "notes": "Please call when you arrive"
  }')

echo "$RIDE_RESPONSE" | jq

# Extract ride ID
RIDE_ID=$(echo "$RIDE_RESPONSE" | jq -r '.data.id')
echo -e "\nRide ID: $RIDE_ID"

# HTTPie equivalent
# http POST "$BASE_URL/rides" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   pickupLocation:='{"latitude": 40.7128, "longitude": -74.0060}' \
#   dropoffLocation:='{"latitude": 40.7589, "longitude": -73.9851}' \
#   vehicleType="economy" \
#   passengers:=2 \
#   notes="Please call when you arrive"

# ===========================================
# 3. Create Scheduled Ride
# ===========================================
echo -e "\n3. Create Scheduled Ride"
curl -X POST "$BASE_URL/rides" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "pickupLocation": {
      "latitude": 40.7128,
      "longitude": -74.0060,
      "address": "123 Main St, New York, NY 10001"
    },
    "dropoffLocation": {
      "latitude": 40.7589,
      "longitude": -73.9851,
      "address": "456 Broadway, New York, NY 10013"
    },
    "vehicleType": "comfort",
    "scheduledTime": "2024-12-25T10:00:00Z",
    "paymentMethodId": "pm_123456789"
  }' | jq

# ===========================================
# 4. Get Ride Details
# ===========================================
echo -e "\n4. Get Ride Details"
curl -X GET "$BASE_URL/rides/$RIDE_ID" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/$RIDE_ID" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 5. Get Ride Status
# ===========================================
echo -e "\n5. Get Ride Status"
curl -X GET "$BASE_URL/rides/$RIDE_ID/status" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/$RIDE_ID/status" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 6. Get Real-time Tracking
# ===========================================
echo -e "\n6. Get Real-time Tracking"
curl -X GET "$BASE_URL/rides/$RIDE_ID/tracking" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/$RIDE_ID/tracking" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 7. Cancel Ride
# ===========================================
echo -e "\n7. Cancel Ride"
curl -X POST "$BASE_URL/rides/$RIDE_ID/cancel" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "reason": "change_of_plans",
    "details": "Found alternative transportation"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/$RIDE_ID/cancel" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   reason="change_of_plans" \
#   details="Found alternative transportation"

# ===========================================
# 8. Rate Ride
# ===========================================
echo -e "\n8. Rate Completed Ride"
curl -X POST "$BASE_URL/rides/$RIDE_ID/rating" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "rating": 5,
    "comment": "Excellent service! Very professional driver.",
    "tags": ["friendly", "clean_vehicle", "safe_driving"],
    "tip": 5.00
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/$RIDE_ID/rating" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   rating:=5 \
#   comment="Excellent service!" \
#   tags:='["friendly", "clean_vehicle"]' \
#   tip:=5.00

# ===========================================
# 9. Get Active Ride
# ===========================================
echo -e "\n9. Get Rider's Active Ride"
curl -X GET "$BASE_URL/rides/rider/active" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/rider/active" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 10. Get Ride History
# ===========================================
echo -e "\n10. Get Ride History"
curl -X GET "$BASE_URL/rides/rider/history?page=1&limit=10&status=completed" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/rider/history" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   page==1 limit==10 status==completed

# ===========================================
# 11. Get Ride History with Date Filter
# ===========================================
echo -e "\n11. Get Ride History (Date Filtered)"
curl -X GET "$BASE_URL/rides/rider/history?startDate=2024-01-01&endDate=2024-12-31" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/rider/history" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   startDate==2024-01-01 endDate==2024-12-31

# ===========================================
# DRIVER ENDPOINTS
# ===========================================

echo -e "\n=========================================="
echo "Driver Endpoints"
echo "=========================================="

# ===========================================
# 12. Accept Ride (Driver)
# ===========================================
echo -e "\n12. Driver: Accept Ride"
curl -X POST "$BASE_URL/rides/$RIDE_ID/accept" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/$RIDE_ID/accept" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 13. Decline Ride (Driver)
# ===========================================
echo -e "\n13. Driver: Decline Ride"
curl -X POST "$BASE_URL/rides/$RIDE_ID/decline" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "reason": "Too far away"
  }' | jq

# ===========================================
# 14. Mark Arrived (Driver)
# ===========================================
echo -e "\n14. Driver: Mark Arrived at Pickup"
curl -X POST "$BASE_URL/rides/$RIDE_ID/arrived" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/$RIDE_ID/arrived" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 15. Start Ride (Driver)
# ===========================================
echo -e "\n15. Driver: Start Ride"
curl -X POST "$BASE_URL/rides/$RIDE_ID/start" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/$RIDE_ID/start" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 16. Update Location (Driver)
# ===========================================
echo -e "\n16. Driver: Update Location"
curl -X POST "$BASE_URL/rides/$RIDE_ID/location" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "latitude": 40.7300,
    "longitude": -74.0100,
    "heading": 45,
    "speed": 35.5
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/$RIDE_ID/location" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   latitude:=40.7300 longitude:=-74.0100 heading:=45 speed:=35.5

# ===========================================
# 17. Complete Ride (Driver)
# ===========================================
echo -e "\n17. Driver: Complete Ride"
curl -X POST "$BASE_URL/rides/$RIDE_ID/complete" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "actualDropoffLocation": {
      "latitude": 40.7589,
      "longitude": -73.9851,
      "address": "456 Broadway, New York, NY 10013"
    },
    "actualDistance": 8.5,
    "actualDuration": 1200
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/rides/$RIDE_ID/complete" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   actualDropoffLocation:='{"latitude": 40.7589, "longitude": -73.9851}' \
#   actualDistance:=8.5 actualDuration:=1200

# ===========================================
# 18. Get Driver's Active Ride
# ===========================================
echo -e "\n18. Driver: Get Active Ride"
curl -X GET "$BASE_URL/rides/driver/active" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/driver/active" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 19. Get Driver's Ride History
# ===========================================
echo -e "\n19. Driver: Get Ride History"
curl -X GET "$BASE_URL/rides/driver/history?page=1&limit=20" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/rides/driver/history" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   page==1 limit==20

echo -e "\n=========================================="
echo "Ride examples completed!"
echo "=========================================="
