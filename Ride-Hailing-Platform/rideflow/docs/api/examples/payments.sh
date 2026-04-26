#!/bin/bash

# RideFlow API - Payment Service Examples
# These examples demonstrate payment operations

BASE_URL="https://api.rideflow.com/api/v1"
ACCESS_TOKEN="your_access_token_here"
USER_ID="550e8400-e29b-41d4-a716-446655440000"

echo "=========================================="
echo "RideFlow API - Payment Service Examples"
echo "=========================================="

# ===========================================
# 1. Get Payment Providers
# ===========================================
echo -e "\n1. Get Enabled Payment Providers"
curl -X GET "$BASE_URL/payments/providers" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/providers" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 2. Get Payment Methods
# ===========================================
echo -e "\n2. Get User's Payment Methods"
curl -X GET "$BASE_URL/payments/users/$USER_ID/payment-methods" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/users/$USER_ID/payment-methods" \
#   "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 3. Add Payment Method (Card)
# ===========================================
echo -e "\n3. Add Payment Method - Credit Card"
PAYMENT_METHOD_RESPONSE=$(curl -s -X POST "$BASE_URL/payments/users/$USER_ID/payment-methods" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "provider": "stripe",
    "type": "card",
    "token": "tok_visa_debit",
    "billingDetails": {
      "name": "John Doe",
      "email": "john@example.com",
      "phone": "+1234567890"
    },
    "setAsDefault": true
  }')

echo "$PAYMENT_METHOD_RESPONSE" | jq

METHOD_ID=$(echo "$PAYMENT_METHOD_RESPONSE" | jq -r '.data.id')

# HTTPie equivalent
# http POST "$BASE_URL/payments/users/$USER_ID/payment-methods" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   provider="stripe" type="card" token="tok_visa_debit" \
#   billingDetails:='{"name": "John Doe", "email": "john@example.com"}' \
#   setAsDefault:=true

# ===========================================
# 4. Set Default Payment Method
# ===========================================
echo -e "\n4. Set Default Payment Method"
curl -X PATCH "$BASE_URL/payments/users/$USER_ID/payment-methods/$METHOD_ID/default" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http PATCH "$BASE_URL/payments/users/$USER_ID/payment-methods/$METHOD_ID/default" \
#   "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 5. Create Checkout Session
# ===========================================
echo -e "\n5. Create Checkout Session"
curl -X POST "$BASE_URL/payments/checkout-session" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "x-user-id: $USER_ID" \
  -d '{
    "provider": "stripe",
    "amount": 50.00,
    "currency": "USD",
    "description": "Wallet top-up",
    "successUrl": "https://app.rideflow.com/payment/success",
    "cancelUrl": "https://app.rideflow.com/payment/cancel",
    "metadata": {
      "userId": "'"$USER_ID"'",
      "type": "wallet_topup"
    }
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/payments/checkout-session" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   x-user-id:"$USER_ID" \
#   provider="stripe" amount:=50.00 currency="USD" \
#   successUrl="https://app.rideflow.com/payment/success" \
#   cancelUrl="https://app.rideflow.com/payment/cancel"

# ===========================================
# 6. Create Payment Intent
# ===========================================
echo -e "\n6. Create Payment Intent"
INTENT_RESPONSE=$(curl -s -X POST "$BASE_URL/payments/payment-intents" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "x-user-id: $USER_ID" \
  -d '{
    "provider": "stripe",
    "amount": 25.50,
    "currency": "USD",
    "paymentMethodId": "'"$METHOD_ID"'",
    "description": "Ride payment",
    "captureMethod": "automatic",
    "metadata": {
      "rideId": "ride_123456"
    },
    "idempotencyKey": "'"$(uuidgen)"'"
  }')

echo "$INTENT_RESPONSE" | jq

TRANSACTION_ID=$(echo "$INTENT_RESPONSE" | jq -r '.data.intentId')

# HTTPie equivalent
# http POST "$BASE_URL/payments/payment-intents" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   x-user-id:"$USER_ID" \
#   provider="stripe" amount:=25.50 currency="USD" \
#   paymentMethodId="$METHOD_ID" description="Ride payment"

# ===========================================
# 7. Capture Payment
# ===========================================
echo -e "\n7. Capture Payment"
curl -X POST "$BASE_URL/payments/transactions/$TRANSACTION_ID/capture" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "amount": 25.50
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/payments/transactions/$TRANSACTION_ID/capture" \
#   "Authorization: Bearer $ACCESS_TOKEN" amount:=25.50

# ===========================================
# 8. Refund Payment
# ===========================================
echo -e "\n8. Refund Payment"
curl -X POST "$BASE_URL/payments/transactions/$TRANSACTION_ID/refund" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "amount": 10.00,
    "reason": "Ride cancelled by driver"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/payments/transactions/$TRANSACTION_ID/refund" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   amount:=10.00 reason="Ride cancelled by driver"

# ===========================================
# 9. Get Wallet Balance
# ===========================================
echo -e "\n9. Get Wallet Balance"
curl -X GET "$BASE_URL/payments/wallet/$USER_ID" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/wallet/$USER_ID" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 10. Top Up Wallet
# ===========================================
echo -e "\n10. Top Up Wallet"
curl -X POST "$BASE_URL/payments/wallet/topup" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "x-user-id: $USER_ID" \
  -d '{
    "provider": "stripe",
    "amount": 100.00,
    "currency": "USD",
    "paymentMethodId": "'"$METHOD_ID"'"
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/payments/wallet/topup" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   x-user-id:"$USER_ID" \
#   provider="stripe" amount:=100.00 currency="USD" \
#   paymentMethodId="$METHOD_ID"

# ===========================================
# 11. Get Subscription Plans
# ===========================================
echo -e "\n11. Get Subscription Plans"
curl -X GET "$BASE_URL/payments/plans?userType=rider" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/plans" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   userType==rider

# ===========================================
# 12. Create Subscription Checkout
# ===========================================
echo -e "\n12. Create Subscription Checkout"
curl -X POST "$BASE_URL/payments/subscriptions/checkout" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "x-user-id: $USER_ID" \
  -d '{
    "provider": "stripe",
    "planId": "plan_123456",
    "successUrl": "https://app.rideflow.com/subscription/success",
    "cancelUrl": "https://app.rideflow.com/subscription/cancel",
    "trialDays": 7
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/payments/subscriptions/checkout" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   x-user-id:"$USER_ID" \
#   provider="stripe" planId="plan_123456" \
#   successUrl="https://app.rideflow.com/subscription/success" \
#   cancelUrl="https://app.rideflow.com/subscription/cancel" \
#   trialDays:=7

# ===========================================
# 13. Get Active Subscription
# ===========================================
echo -e "\n13. Get Active Subscription"
curl -X GET "$BASE_URL/payments/subscriptions/$USER_ID" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/subscriptions/$USER_ID" \
#   "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 14. Cancel Subscription
# ===========================================
echo -e "\n14. Cancel Subscription"
curl -X POST "$BASE_URL/payments/subscriptions/$USER_ID/cancel" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "immediately": false
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/payments/subscriptions/$USER_ID/cancel" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   immediately:=false

# ===========================================
# 15. Get Transaction History
# ===========================================
echo -e "\n15. Get Transaction History"
curl -X GET "$BASE_URL/payments/users/$USER_ID/transactions?type=ride&status=completed&limit=20" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/users/$USER_ID/transactions" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   type==ride status==completed limit==20

# ===========================================
# 16. Get Transaction History (Date Range)
# ===========================================
echo -e "\n16. Get Transaction History (Date Range)"
curl -X GET "$BASE_URL/payments/users/$USER_ID/transactions?startDate=2024-01-01&endDate=2024-12-31" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/users/$USER_ID/transactions" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   startDate==2024-01-01 endDate==2024-12-31

# ===========================================
# 17. Validate In-App Purchase (iOS)
# ===========================================
echo -e "\n17. Validate iOS In-App Purchase"
curl -X POST "$BASE_URL/payments/iap/validate" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "x-user-id: $USER_ID" \
  -d '{
    "receipt": "base64_encoded_receipt_data",
    "productId": "com.rideflow.coins.500",
    "platform": "ios",
    "isSubscription": false
  }' | jq

# HTTPie equivalent
# http POST "$BASE_URL/payments/iap/validate" \
#   "Authorization: Bearer $ACCESS_TOKEN" \
#   x-user-id:"$USER_ID" \
#   receipt="base64_encoded_receipt_data" \
#   productId="com.rideflow.coins.500" \
#   platform="ios" isSubscription:=false

# ===========================================
# 18. Delete Payment Method
# ===========================================
echo -e "\n18. Delete Payment Method"
curl -X DELETE "$BASE_URL/payments/users/$USER_ID/payment-methods/$METHOD_ID" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http DELETE "$BASE_URL/payments/users/$USER_ID/payment-methods/$METHOD_ID" \
#   "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# PROVIDER-SPECIFIC ENDPOINTS
# ===========================================

echo -e "\n=========================================="
echo "Provider-Specific Endpoints"
echo "=========================================="

# ===========================================
# 19. Stripe - Create Setup Intent
# ===========================================
echo -e "\n19. Stripe: Create Setup Intent"
curl -X POST "$BASE_URL/payments/stripe/setup-intent" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -d '{
    "customerId": "cus_123456"
  }' | jq

# ===========================================
# 20. PayPal - Get Client Token
# ===========================================
echo -e "\n20. PayPal: Get Client Token"
curl -X GET "$BASE_URL/payments/paypal/client-token" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/paypal/client-token" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 21. Flutterwave - Get Banks
# ===========================================
echo -e "\n21. Flutterwave: Get Banks by Country"
curl -X GET "$BASE_URL/payments/flutterwave/banks/NG" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/flutterwave/banks/NG" "Authorization: Bearer $ACCESS_TOKEN"

# ===========================================
# 22. Paystack - Get Banks
# ===========================================
echo -e "\n22. Paystack: Get Banks"
curl -X GET "$BASE_URL/payments/paystack/banks?currency=NGN" \
  -H "Authorization: Bearer $ACCESS_TOKEN" | jq

# HTTPie equivalent
# http GET "$BASE_URL/payments/paystack/banks" \
#   "Authorization: Bearer $ACCESS_TOKEN" currency==NGN

echo -e "\n=========================================="
echo "Payment examples completed!"
echo "=========================================="
