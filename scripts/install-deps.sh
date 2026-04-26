#!/bin/bash
# Install dependencies for RideFlow services

SERVICES_DIR="/c/Users/citad/OneDrive/Documents/RideFlow/Ride-Hailing-Platform/rideflow/backend/services"

for service in pricing-service safety-service admin-service ai-service maps-service; do
  echo "Installing dependencies for $service..."
  cd "$SERVICES_DIR/$service"
  npm i
  echo "Done with $service"
done

echo "All services installed"
