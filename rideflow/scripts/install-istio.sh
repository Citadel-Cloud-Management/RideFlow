#!/bin/bash
set -e

echo "Installing Istio for RideFlow..."

# Download Istio
curl -L https://istio.io/downloadIstio | ISTIO_VERSION=1.20.0 sh -
cd istio-1.20.0
export PATH=$PWD/bin:$PATH

# Install Istio with custom configuration
istioctl install -f ../infrastructure/kubernetes/base/istio/istio-config.yaml -y

# Enable sidecar injection for rideflow namespace
kubectl label namespace rideflow istio-injection=enabled --overwrite

# Apply mTLS policy
kubectl apply -f ../infrastructure/kubernetes/base/istio/mtls-policy.yaml

# Apply gateway and virtual services
kubectl apply -f ../infrastructure/kubernetes/base/istio/gateway.yaml

# Apply authorization policies
kubectl apply -f ../infrastructure/kubernetes/base/istio/authorization.yaml

# Apply traffic management
kubectl apply -f ../infrastructure/kubernetes/base/istio/traffic-management.yaml

# Apply observability
kubectl apply -f ../infrastructure/kubernetes/base/istio/observability.yaml

# Install Kiali dashboard
kubectl apply -f https://raw.githubusercontent.com/istio/istio/release-1.20/samples/addons/kiali.yaml

echo "Istio installation complete!"
echo "Access Kiali: kubectl port-forward svc/kiali -n istio-system 20001:20001"
