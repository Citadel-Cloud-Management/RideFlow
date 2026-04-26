#!/bin/bash
# Build script for RideFlow backend services
# Run this script from the RideFlow directory

set -e

SERVICES_DIR="/c/Users/citad/OneDrive/Documents/RideFlow/Ride-Hailing-Platform/rideflow/backend/services"

# List of services to build
SERVICES=(
  "pricing-service"
  "safety-service"
  "admin-service"
  "ai-service"
  "maps-service"
)

echo "==========================================="
echo "RideFlow Backend Services Build Script"
echo "==========================================="

# Step 1: Install dependencies for all services
echo ""
echo "Step 1: Installing dependencies..."
echo "-------------------------------------------"

for service in "${SERVICES[@]}"; do
  echo "Installing dependencies for $service..."
  cd "$SERVICES_DIR/$service"
  npm install

  # If service has Prisma, generate client
  if [ -d "prisma" ]; then
    echo "Generating Prisma client for $service..."
    npx prisma generate
  fi

  echo "Done with $service dependencies"
  echo ""
done

# Step 2: Build all services
echo ""
echo "Step 2: Building services..."
echo "-------------------------------------------"

for service in "${SERVICES[@]}"; do
  echo "Building $service..."
  cd "$SERVICES_DIR/$service"
  npm run build

  if [ $? -eq 0 ]; then
    echo "[SUCCESS] $service built successfully"
  else
    echo "[FAILED] $service build failed"
    exit 1
  fi
  echo ""
done

echo "==========================================="
echo "All services built successfully!"
echo "==========================================="
