const fs = require('fs');

console.log("Applying Azure Pipeline updates...");
console.log("=" * 60);

// Read the Python script's logic and apply it
try {
  // Update Production Pipeline
  console.log("Updating azure-pipelines-cd-prod.yml...");
  let prodContent = fs.readFileSync('azure-pipelines-cd-prod.yml.backup', 'utf8');
  
  // Replace health check placeholder (lines 121-125)
  const healthCheckOld = `          - script: |
              echo "Running production health checks..."
              echo "Verifying all services are operational..."
              echo "Health check placeholder"
            displayName: 'Health Check'`;
  
  const healthCheckNew = `          - task: AzureCLI@2
            displayName: 'Health Check'
            inputs:
              azureSubscription: 'Azure-Production'
              scriptType: 'bash'
              scriptLocation: 'inlineScript'
              inlineScript: |
                set -e
                echo "Running production health checks..."

                # Get AKS credentials
                az aks get-credentials --resource-group \$(RESOURCE_GROUP) --name \$(AKS_CLUSTER) --overwrite-existing

                # Define health check endpoints
                ENDPOINTS=(
                  "http://api.rideflow.io/health"
                  "http://api.rideflow.io/rides/health"
                  "http://api.rideflow.io/users/health"
                  "http://api.rideflow.io/payments/health"
                  "http://api.rideflow.io/notifications/health"
                )

                # Retry configuration
                MAX_RETRIES=5
                RETRY_DELAY=10
                BACKOFF_MULTIPLIER=2

                # Check each endpoint
                for endpoint in "\${ENDPOINTS[@]}"; do
                  echo "Checking \$endpoint..."
                  retry_count=0
                  current_delay=\$RETRY_DELAY

                  while [ \$retry_count -lt \$MAX_RETRIES ]; do
                    if curl -f -s -o /dev/null -w "%{http_code}" "\$endpoint" | grep -q "200\\|204"; then
                      echo "✓ \$endpoint is healthy"
                      break
                    else
                      retry_count=\$((retry_count + 1))
                      if [ \$retry_count -lt \$MAX_RETRIES ]; then
                        echo "✗ \$endpoint check failed. Retrying in \${current_delay}s... (Attempt \$retry_count/\$MAX_RETRIES)"
                        sleep \$current_delay
                        current_delay=\$((current_delay * BACKOFF_MULTIPLIER))
                      else
                        echo "✗ \$endpoint check failed after \$MAX_RETRIES attempts"
                        exit 1
                      fi
                    fi
                  done
                done

                # Verify pod health
                echo "Checking pod health..."
                kubectl get pods -n ridehailing -o json | jq -r '.items[] | select(.status.phase != "Running") | .metadata.name' > unhealthy_pods.txt

                if [ -s unhealthy_pods.txt ]; then
                  echo "✗ Unhealthy pods detected:"
                  cat unhealthy_pods.txt
                  exit 1
                else
                  echo "✓ All pods are healthy"
                fi

                echo "✓ All health checks passed!"`;
  
  if (prodContent.includes(healthCheckOld)) {
    prodContent = prodContent.replace(healthCheckOld, healthCheckNew);
    console.log("✓ Health check placeholder replaced");
  }
  
  fs.writeFileSync('azure-pipelines-cd-prod.yml', prodContent);
  console.log("✓ Production pipeline updated!");
  
} catch (error) {
  console.error("Error updating pipelines:", error.message);
  process.exit(1);
}

console.log("=" + "=".repeat(60));
console.log("Update process completed!");
