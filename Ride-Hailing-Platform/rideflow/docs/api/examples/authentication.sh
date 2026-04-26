#!/bin/bash

# RideFlow API - Authentication Examples
# These examples demonstrate various authentication methods

BASE_URL="https://api.rideflow.com/api/v1"

echo "=========================================="
echo "RideFlow API - Authentication Examples"
echo "=========================================="

# ===========================================
# 1. User Registration
# ===========================================
echo -e "\n1. Register New User"
curl -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "newuser@example.com",
    "phone": "+1234567890",
    "password": "SecurePass123!",
    "name": "John Doe",
    "role": "rider"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/register" \
#   email="newuser@example.com" \
#   phone="+1234567890" \
#   password="SecurePass123!" \
#   name="John Doe" \
#   role="rider"

# ===========================================
# 2. Email/Password Login
# ===========================================
echo -e "\n2. Login with Email/Password"
LOGIN_RESPONSE=$(curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{
    "identifier": "user@example.com",
    "password": "SecurePass123!"
  }')

echo "$LOGIN_RESPONSE" | jq

# Extract access token
ACCESS_TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.data.accessToken')
REFRESH_TOKEN=$(echo "$LOGIN_RESPONSE" | jq -r '.data.refreshToken')

echo -e "\nAccess Token: $ACCESS_TOKEN"

# HTTPie equivalent
# http POST "$BASE_URL/auth/login" \
#   identifier="user@example.com" \
#   password="SecurePass123!"

# ===========================================
# 3. Phone/OTP Login
# ===========================================
echo -e "\n3. Phone/OTP Authentication"

# Step 1: Request OTP
echo "Step 1: Request OTP"
curl -X POST "$BASE_URL/auth/login/phone" \
  -H "Content-Type: application/json" \
  -d '{
    "phone": "+1234567890",
    "channel": "sms"
  }' | jq

# Step 2: Verify OTP
echo -e "\nStep 2: Verify OTP"
curl -X POST "$BASE_URL/auth/login/phone/verify" \
  -H "Content-Type: application/json" \
  -H "x-device-id: device_123456" \
  -d '{
    "phone": "+1234567890",
    "otp": "123456"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/login/phone" phone="+1234567890" channel="sms"
# http POST "$BASE_URL/auth/login/phone/verify" phone="+1234567890" otp="123456" x-device-id:device_123456

# ===========================================
# 4. OAuth Login (Google)
# ===========================================
echo -e "\n4. OAuth Login - Google"
curl -X POST "$BASE_URL/auth/oauth/google" \
  -H "Content-Type: application/json" \
  -H "x-device-id: device_123456" \
  -d '{
    "token": "google_oauth_token_here"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/oauth/google" token="google_oauth_token_here" x-device-id:device_123456

# ===========================================
# 5. Get Current User
# ===========================================
echo -e "\n5. Get Current User Profile"
curl -X GET "$BASE_URL/auth/me" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/auth/me" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 6. Refresh Access Token
# ===========================================
echo -e "\n6. Refresh Access Token"
REFRESH_RESPONSE=$(curl -s -X POST "$BASE_URL/auth/refresh" \
  -H "Content-Type: application/json" \
  -d "{
    \"refreshToken\": \"$REFRESH_TOKEN\"
  }")

echo "$REFRESH_RESPONSE" | jq

# Update access token
NEW_ACCESS_TOKEN=$(echo "$REFRESH_RESPONSE" | jq -r '.data.accessToken')

# HTTPie equivalent
# http POST "$BASE_URL/auth/refresh" refreshToken="$REFRESH_TOKEN"

# ===========================================
# 7. Change Password
# ===========================================
echo -e "\n7. Change Password"
curl -X POST "$BASE_URL/auth/password/change" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "currentPassword": "SecurePass123!",
    "newPassword": "NewSecurePass456!"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/password/change" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   currentPassword="SecurePass123!" \
#   newPassword="NewSecurePass456!"

# ===========================================
# 8. Request Password Reset
# ===========================================
echo -e "\n8. Request Password Reset"
curl -X POST "$BASE_URL/auth/password/reset/request" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "user@example.com"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/password/reset/request" email="user@example.com"

# ===========================================
# 9. Verify Reset Token
# ===========================================
echo -e "\n9. Verify Password Reset Token"
curl -X POST "$BASE_URL/auth/password/reset/verify" \
  -H "Content-Type: application/json" \
  -d '{
    "token": "reset_token_here"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/password/reset/verify" token="reset_token_here"

# ===========================================
# 10. Confirm Password Reset
# ===========================================
echo -e "\n10. Confirm Password Reset"
curl -X POST "$BASE_URL/auth/password/reset/confirm" \
  -H "Content-Type: application/json" \
  -d '{
    "token": "reset_token_here",
    "newPassword": "NewSecurePass789!"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/password/reset/confirm" \
#   token="reset_token_here" \
#   newPassword="NewSecurePass789!"

# ===========================================
# 11. Logout
# ===========================================
echo -e "\n11. Logout"
curl -X POST "$BASE_URL/auth/logout" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/logout" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 12. Logout from All Devices
# ===========================================
echo -e "\n12. Logout from All Devices"
curl -X POST "$BASE_URL/auth/logout/all" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http POST "$BASE_URL/auth/logout/all" "Authorization: Bearer $ACCESS_TOKEN"

echo -e "\n=========================================="
echo "Authentication examples completed!"
echo "=========================================="
