#!/bin/bash

# RideFlow API - User Service Examples
# These examples demonstrate user profile management

BASE_URL="https://api.rideflow.com/api/v1"
ACCESS_TOKEN="your_access_token_here"
USER_ID="550e8400-e29b-41d4-a716-446655440000"

echo "=========================================="
echo "RideFlow API - User Service Examples"
echo "=========================================="

# ===========================================
# 1. Get Current User
# ===========================================
echo -e "\n1. Get Current User Profile"
curl -X GET "$BASE_URL/users/me" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 2. Get User by ID
# ===========================================
echo -e "\n2. Get User by ID"
curl -X GET "$BASE_URL/users/$USER_ID" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 3. Update User Profile
# ===========================================
echo -e "\n3. Update User Profile"
curl -X PUT "$BASE_URL/users/$USER_ID/profile" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "bio": "Frequent traveler and tech enthusiast",
    "language": "en",
    "timezone": "America/New_York"
  }' | jq

# ===========================================
# 4. Get Favorite Locations
# ===========================================
echo -e "\n4. Get Favorite Locations"
curl -X GET "$BASE_URL/users/$USER_ID/favorites" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 5. Add Favorite Location
# ===========================================
echo -e "\n5. Add Favorite Location"
curl -X POST "$BASE_URL/users/$USER_ID/favorites" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "name": "Home",
    "address": "123 Main St, New York, NY 10001",
    "latitude": 40.7128,
    "longitude": -74.0060,
    "type": "home"
  }' | jq

# ===========================================
# 6. Get Addresses
# ===========================================
echo -e "\n6. Get Saved Addresses"
curl -X GET "$BASE_URL/users/$USER_ID/addresses" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 7. Add Address
# ===========================================
echo -e "\n7. Add New Address"
curl -X POST "$BASE_URL/users/$USER_ID/addresses" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "type": "home",
    "street": "123 Main St",
    "city": "New York",
    "state": "NY",
    "postalCode": "10001",
    "country": "USA",
    "isDefault": true
  }' | jq

# ===========================================
# 8. Get Preferences
# ===========================================
echo -e "\n8. Get User Preferences"
curl -X GET "$BASE_URL/users/$USER_ID/preferences" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 9. Update Preferences
# ===========================================
echo -e "\n9. Update User Preferences"
curl -X PUT "$BASE_URL/users/$USER_ID/preferences" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "ridePreferences": {
      "autoAcceptRide": false,
      "preferredVehicleType": "comfort",
      "musicPreference": "no_music",
      "temperaturePreference": "cool"
    },
    "accessibility": {
      "wheelchairAccessible": false,
      "hearingImpaired": false,
      "visuallyImpaired": false
    }
  }' | jq

# ===========================================
# 10. Get Notification Settings
# ===========================================
echo -e "\n10. Get Notification Settings"
curl -X GET "$BASE_URL/users/$USER_ID/notifications" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 11. Update Notification Settings
# ===========================================
echo -e "\n11. Update Notification Settings"
curl -X PUT "$BASE_URL/users/$USER_ID/notifications" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "email": true,
    "sms": true,
    "push": true,
    "rideUpdates": true,
    "promotions": false,
    "newsletter": false
  }' | jq

# ===========================================
# 12. Get Emergency Contacts
# ===========================================
echo -e "\n12. Get Emergency Contacts"
curl -X GET "$BASE_URL/users/$USER_ID/emergency-contacts" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# ===========================================
# 13. Add Emergency Contact
# ===========================================
echo -e "\n13. Add Emergency Contact"
curl -X POST "$BASE_URL/users/$USER_ID/emergency-contacts" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "name": "Jane Doe",
    "phone": "+1234567890",
    "relationship": "spouse"
  }' | jq

echo -e "\n=========================================="
echo "User service examples completed!"
echo "=========================================="
