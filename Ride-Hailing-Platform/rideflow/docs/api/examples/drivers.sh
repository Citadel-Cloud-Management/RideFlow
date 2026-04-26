#!/bin/bash

# RideFlow API - Driver Service Examples
# These examples demonstrate driver operations

BASE_URL="https://api.rideflow.com/api/v1"
ACCESS_TOKEN="your_access_token_here"
USER_ID="550e8400-e29b-41d4-a716-446655440000"

echo "=========================================="
echo "RideFlow API - Driver Service Examples"
echo "=========================================="

# ===========================================
# 1. Create Driver Profile
# ===========================================
echo -e "\n1. Create Driver Profile"
DRIVER_RESPONSE=$(curl -s -X POST "$BASE_URL/drivers" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "userId": "'"$USER_ID"'",
    "licenseNumber": "DL123456789",
    "licenseExpiry": "2026-12-31",
    "licenseState": "NY",
    "backgroundCheckStatus": "pending",
    "vehicleInfo": {
      "make": "Toyota",
      "model": "Camry",
      "year": 2022,
      "licensePlate": "ABC123",
      "color": "Black",
      "vehicleType": "comfort",
      "seats": 4
    }
  }')

echo "$DRIVER_RESPONSE" | jq

DRIVER_ID=$(echo "$DRIVER_RESPONSE" | jq -r '.data.id')
echo -e "\nDriver ID: $DRIVER_ID"

# ===========================================
# 2. Get Driver Profile
# ===========================================
echo -e "\n2. Get Driver Profile"
curl -X GET "$BASE_URL/drivers/$DRIVER_ID" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 3. Get Driver by User ID
# ===========================================
echo -e "\n3. Get Driver by User ID"
curl -X GET "$BASE_URL/drivers/user/$USER_ID" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 4. Update Driver Profile
# ===========================================
echo -e "\n4. Update Driver Profile"
curl -X PATCH "$BASE_URL/drivers/$DRIVER_ID" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "licenseExpiry": "2027-12-31",
    "emergencyContact": {
      "name": "Jane Doe",
      "phone": "+1234567890"
    }
  }' | jq

# ===========================================
# 5. Update Vehicle
# ===========================================
echo -e "\n5. Update Vehicle Information"
curl -X PUT "$BASE_URL/drivers/$DRIVER_ID/vehicle" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "make": "Honda",
    "model": "Accord",
    "year": 2023,
    "licensePlate": "XYZ789",
    "color": "Silver",
    "vehicleType": "premium",
    "seats": 4,
    "registrationExpiry": "2025-12-31",
    "insuranceExpiry": "2025-06-30"
  }' | jq

# ===========================================
# 6. Set Online Status
# ===========================================
echo -e "\n6. Set Driver Online"
curl -X PATCH "$BASE_URL/drivers/$DRIVER_ID/status" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "status": "online"
  }' | jq

# ===========================================
# 7. Update Driver Location
# ===========================================
echo -e "\n7. Update Driver Location"
curl -X POST "$BASE_URL/drivers/$DRIVER_ID/location" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "latitude": 40.7128,
    "longitude": -74.0060,
    "heading": 45,
    "speed": 35.5,
    "accuracy": 10
  }' | jq

# ===========================================
# 8. Get Driver Location
# ===========================================
echo -e "\n8. Get Driver Location"
curl -X GET "$BASE_URL/drivers/$DRIVER_ID/location" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 9. Set Current Ride
# ===========================================
echo -e "\n9. Set Current Ride"
curl -X PATCH "$BASE_URL/drivers/$DRIVER_ID/current-ride" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "rideId": "ride_123456789"
  }' | jq

# ===========================================
# 10. Clear Current Ride
# ===========================================
echo -e "\n10. Clear Current Ride"
curl -X PATCH "$BASE_URL/drivers/$DRIVER_ID/current-ride" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "rideId": null
  }' | jq

# ===========================================
# 11. Get Driver Statistics
# ===========================================
echo -e "\n11. Get Driver Statistics"
curl -X GET "$BASE_URL/drivers/$DRIVER_ID/stats" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 12. Get Driver Earnings
# ===========================================
echo -e "\n12. Get Driver Earnings"
curl -X GET "$BASE_URL/drivers/$DRIVER_ID/earnings?startDate=2024-01-01&endDate=2024-12-31" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 13. Get Current Week Earnings
# ===========================================
echo -e "\n13. Get Current Week Earnings"
START_DATE=$(date -d "last monday" +%Y-%m-%d)
END_DATE=$(date +%Y-%m-%d)

curl -X GET "$BASE_URL/drivers/$DRIVER_ID/earnings?startDate=$START_DATE&endDate=$END_DATE" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 14. Set Offline Status
# ===========================================
echo -e "\n14. Set Driver Offline"
curl -X PATCH "$BASE_URL/drivers/$DRIVER_ID/status" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "status": "offline"
  }' | jq

# ===========================================
# 15. Bulk Get Drivers (Internal)
# ===========================================
echo -e "\n15. Bulk Get Drivers"
curl -X POST "$BASE_URL/drivers/bulk" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "ids": [
      "driver_1",
      "driver_2",
      "driver_3"
    ]
  }' | jq

echo -e "\n=========================================="
echo "Driver service examples completed!"
echo "=========================================="
