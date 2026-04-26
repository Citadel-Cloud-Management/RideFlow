# Grafana Dashboards Deployment Guide

This guide covers deploying the RideFlow Grafana dashboards to your monitoring infrastructure.

## Prerequisites

- Grafana 9.x or 10.x installed
- Prometheus data source configured in Grafana
- Kubernetes cluster with monitoring stack (Prometheus, exporters)
- Access to Grafana with admin or editor permissions

## Deployment Methods

### Method 1: Kubernetes ConfigMap (Recommended)

#### Step 1: Create ConfigMap for Dashboards

```bash
# Create ConfigMap from dashboard files
kubectl create configmap grafana-dashboards \
  --from-file=dashboards/ \
  -n monitoring

# Verify ConfigMap
kubectl describe configmap grafana-dashboards -n monitoring
```

#### Step 2: Create ConfigMap for Provisioning

```bash
# Create ConfigMap for provisioning configuration
kubectl create configmap grafana-dashboard-provisioning \
  --from-file=provisioning/dashboards/dashboards.yaml \
  -n monitoring

# Verify ConfigMap
kubectl describe configmap grafana-dashboard-provisioning -n monitoring
```

#### Step 3: Update Grafana Deployment

Add volumes and volume mounts to your Grafana deployment:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: grafana
  namespace: monitoring
spec:
  template:
    spec:
      containers:
      - name: grafana
        image: grafana/grafana:10.2.0
        volumeMounts:
        - name: dashboard-provisioning
          mountPath: /etc/grafana/provisioning/dashboards
        - name: dashboards
          mountPath: /etc/grafana/dashboards
      volumes:
      - name: dashboard-provisioning
        configMap:
          name: grafana-dashboard-provisioning
      - name: dashboards
        configMap:
          name: grafana-dashboards
```

#### Step 4: Apply Changes

```bash
# Apply the updated deployment
kubectl apply -f grafana-deployment.yaml -n monitoring

# Wait for rollout
kubectl rollout status deployment/grafana -n monitoring

# Verify pods are running
kubectl get pods -n monitoring -l app=grafana
```

---

### Method 2: Grafana UI Import

#### Step 1: Access Grafana

1. Port-forward Grafana service:
   ```bash
   kubectl port-forward svc/grafana 3000:3000 -n monitoring
   ```

2. Open browser: http://localhost:3000
3. Login with admin credentials

#### Step 2: Import Dashboards

For each dashboard JSON file:

1. Click the "+" icon in the sidebar
2. Select "Import"
3. Click "Upload JSON file"
4. Select the dashboard file (e.g., `api-gateway.json`)
5. Configure:
   - Select Prometheus data source
   - Choose folder: "RideFlow"
6. Click "Import"

Repeat for all dashboards:
- `api-gateway.json`
- `auth-service.json`
- `ride-service.json`
- `payment-service.json`
- `matching-service.json`
- `business-metrics.json`
- `infrastructure.json`
- `slo-dashboard.json`

---

### Method 3: Helm Chart (Recommended for Production)

#### Step 1: Update values.yaml

Add to your Grafana Helm chart `values.yaml`:

```yaml
grafana:
  dashboardProviders:
    dashboardproviders.yaml:
      apiVersion: 1
      providers:
      - name: 'RideFlow'
        orgId: 1
        folder: 'RideFlow'
        type: file
        disableDeletion: false
        editable: true
        options:
          path: /var/lib/grafana/dashboards/rideflow

  dashboardsConfigMaps:
    rideflow: "grafana-rideflow-dashboards"

  datasources:
    datasources.yaml:
      apiVersion: 1
      datasources:
      - name: Prometheus
        type: prometheus
        url: http://prometheus-server:9090
        access: proxy
        isDefault: true
```

#### Step 2: Create Dashboard ConfigMap

```bash
# Create ConfigMap with all dashboard files
kubectl create configmap grafana-rideflow-dashboards \
  --from-file=dashboards/ \
  -n monitoring
```

#### Step 3: Deploy Grafana

```bash
# Add Grafana Helm repo
helm repo add grafana https://grafana.github.io/helm-charts
helm repo update

# Install or upgrade Grafana
helm upgrade --install grafana grafana/grafana \
  -f values.yaml \
  -n monitoring \
  --create-namespace
```

---

## Post-Deployment Verification

### 1. Check Dashboard Availability

```bash
# Get Grafana admin password
kubectl get secret grafana -n monitoring -o jsonpath="{.data.admin-password}" | base64 --decode

# Port-forward to access Grafana
kubectl port-forward svc/grafana 3000:3000 -n monitoring
```

Visit http://localhost:3000 and verify:
- [ ] All 8 dashboards are visible in "RideFlow" folder
- [ ] Dashboards load without errors
- [ ] Template variables (namespace) work correctly
- [ ] Prometheus data source is connected

### 2. Verify Metrics

Check that metrics are being collected:

```bash
# Port-forward to Prometheus
kubectl port-forward svc/prometheus-server 9090:9090 -n monitoring
```

Query Prometheus (http://localhost:9090) for key metrics:
```promql
http_requests_total
ride_created_total
payment_transactions_total
matching_requests_total
auth_login_attempts_total
```

### 3. Test Alerts

Verify alert rules are working:
1. Navigate to a dashboard with alerts
2. Check "Alert" tab in panel editor
3. Verify alert state is visible
4. Test by temporarily adjusting thresholds

---

## Configuration

### Update Prometheus Data Source

If your Prometheus URL is different:

1. Navigate to Configuration > Data Sources
2. Select "Prometheus"
3. Update URL to your Prometheus endpoint
4. Click "Save & Test"

### Update Namespace Variable

Default namespace is "production". To change:

1. Open any dashboard
2. Click dashboard settings (gear icon)
3. Go to Variables
4. Edit "namespace" variable
5. Update default value
6. Save dashboard

### Custom Alert Notification Channels

To configure alert notifications:

1. Navigate to Alerting > Notification channels
2. Click "Add channel"
3. Configure (Slack, Email, PagerDuty, etc.)
4. Test notification
5. Update dashboard alerts to use the channel

---

## Updating Dashboards

### Update via ConfigMap (Kubernetes)

```bash
# Update ConfigMap with new dashboard versions
kubectl create configmap grafana-dashboards \
  --from-file=dashboards/ \
  -n monitoring \
  --dry-run=client -o yaml | kubectl apply -f -

# Restart Grafana to reload dashboards
kubectl rollout restart deployment/grafana -n monitoring
```

### Update via Grafana UI

1. Edit dashboard in Grafana UI
2. Save changes
3. Click "Dashboard settings" > "JSON Model"
4. Copy JSON
5. Update local file
6. Commit to version control

---

## Troubleshooting

### Dashboards Not Appearing

**Symptoms**: Dashboards don't show up in Grafana

**Solutions**:
1. Check ConfigMap exists:
   ```bash
   kubectl get configmap grafana-dashboards -n monitoring
   ```
2. Verify volume mount in Grafana pod:
   ```bash
   kubectl exec -it grafana-xxxxx -n monitoring -- ls -la /etc/grafana/dashboards
   ```
3. Check Grafana logs:
   ```bash
   kubectl logs -f deployment/grafana -n monitoring
   ```
4. Verify provisioning config:
   ```bash
   kubectl exec -it grafana-xxxxx -n monitoring -- cat /etc/grafana/provisioning/dashboards/dashboards.yaml
   ```

### No Data in Panels

**Symptoms**: Panels show "No data"

**Solutions**:
1. Verify Prometheus data source is configured and accessible
2. Check if metrics exist in Prometheus:
   ```bash
   kubectl port-forward svc/prometheus-server 9090:9090 -n monitoring
   # Visit http://localhost:9090 and query metrics
   ```
3. Verify namespace variable matches your deployment
4. Check service metric exporters are running:
   ```bash
   kubectl get pods -n monitoring
   ```

### Panel Errors

**Symptoms**: Panels show error messages

**Solutions**:
1. Check PromQL query syntax
2. Verify metric names match what's exported
3. Check label selectors are correct
4. Review Grafana logs for specific errors

### Alert Not Firing

**Symptoms**: Alerts don't trigger when they should

**Solutions**:
1. Verify alert rules are enabled in panel
2. Check alert thresholds are appropriate
3. Verify notification channel is configured
4. Check Grafana alerting logs:
   ```bash
   kubectl logs -f deployment/grafana -n monitoring | grep -i alert
   ```

### High Memory Usage

**Symptoms**: Grafana consuming too much memory

**Solutions**:
1. Reduce dashboard refresh rates
2. Limit time range queries
3. Use recording rules for complex queries
4. Increase Grafana memory limits:
   ```yaml
   resources:
     limits:
       memory: 512Mi
     requests:
       memory: 256Mi
   ```

---

## Monitoring Stack Setup

If you don't have Prometheus and exporters set up:

### Install Prometheus Stack with Helm

```bash
# Add Prometheus Helm repo
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

# Install kube-prometheus-stack (includes Prometheus, Grafana, and exporters)
helm install prometheus prometheus-community/kube-prometheus-stack \
  -n monitoring \
  --create-namespace \
  --set grafana.enabled=false  # We'll use our own Grafana with custom dashboards

# Wait for deployment
kubectl wait --for=condition=Ready pods --all -n monitoring --timeout=300s
```

### Install Service Exporters

```bash
# PostgreSQL Exporter
helm install postgres-exporter prometheus-community/prometheus-postgres-exporter \
  -n monitoring \
  --set config.datasource="postgresql://user:password@postgres:5432/rideflow?sslmode=disable"

# Redis Exporter
helm install redis-exporter prometheus-community/prometheus-redis-exporter \
  -n monitoring \
  --set redisAddress=redis://redis-master:6379

# Kafka Exporter
helm install kafka-exporter prometheus-community/prometheus-kafka-exporter \
  -n monitoring \
  --set kafkaServer={kafka-broker-1:9092,kafka-broker-2:9092}
```

---

## Security Considerations

1. **RBAC**: Limit dashboard edit permissions to authorized users
2. **Data Source Permissions**: Use data source permissions to restrict access
3. **Secrets**: Store Grafana admin password in Kubernetes secrets
4. **Network Policies**: Restrict Grafana network access
5. **TLS**: Enable TLS for Grafana ingress

### Enable Authentication

Update Grafana configuration:

```yaml
grafana.ini:
  server:
    root_url: https://grafana.example.com
  auth:
    disable_login_form: false
  auth.basic:
    enabled: true
  auth.oauth:
    enabled: true
    # Configure OAuth provider
```

---

## Backup and Restore

### Backup Dashboards

```bash
# Export all dashboards
kubectl get configmap grafana-dashboards -n monitoring -o yaml > dashboards-backup.yaml

# Or from Grafana UI:
# Settings > Export > Save JSON to disk
```

### Restore Dashboards

```bash
# Restore from backup
kubectl apply -f dashboards-backup.yaml

# Restart Grafana
kubectl rollout restart deployment/grafana -n monitoring
```

---

## Performance Optimization

### 1. Use Recording Rules

Create `prometheus-rules.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: prometheus-recording-rules
  namespace: monitoring
data:
  recording_rules.yml: |
    groups:
      - name: rideflow_aggregations
        interval: 30s
        rules:
          - record: job:http_requests:availability:5m
            expr: |
              sum(rate(http_requests_total{status!~"5.."}[5m])) by (service, namespace)
              /
              sum(rate(http_requests_total[5m])) by (service, namespace)
```

### 2. Optimize Query Performance

- Use appropriate time ranges
- Reduce refresh rates for non-critical dashboards
- Use panel caching where available
- Implement query result caching

### 3. Resource Limits

```yaml
resources:
  limits:
    cpu: 1000m
    memory: 1Gi
  requests:
    cpu: 500m
    memory: 512Mi
```

---

## Production Checklist

Before deploying to production:

- [ ] All metric exporters are installed and configured
- [ ] Prometheus is scraping all targets
- [ ] Grafana data source is configured correctly
- [ ] All dashboards load without errors
- [ ] Template variables work as expected
- [ ] Alert rules are configured and tested
- [ ] Notification channels are set up
- [ ] RBAC and permissions are configured
- [ ] TLS/SSL is enabled for external access
- [ ] Backup strategy is in place
- [ ] Resource limits are set appropriately
- [ ] Monitoring team has access
- [ ] Documentation is updated

---

## Support and Maintenance

### Regular Maintenance Tasks

1. **Weekly**: Review alert firing frequency
2. **Monthly**: Update dashboard queries based on new metrics
3. **Quarterly**: Review and optimize slow queries
4. **Yearly**: Archive deprecated dashboards

### Getting Help

- Check Grafana logs: `kubectl logs -f deployment/grafana -n monitoring`
- Check Prometheus targets: http://prometheus:9090/targets
- Review documentation: dashboards/README.md
- Contact Platform Engineering team

---

## Additional Resources

- [Grafana Documentation](https://grafana.com/docs/)
- [Prometheus Documentation](https://prometheus.io/docs/)
- [Kubernetes Monitoring Guide](https://kubernetes.io/docs/tasks/debug-application-cluster/resource-usage-monitoring/)
- [PromQL Cheat Sheet](https://promlabs.com/promql-cheat-sheet/)
- [Grafana Dashboard Best Practices](https://grafana.com/docs/grafana/latest/best-practices/best-practices-for-creating-dashboards/)

## Version History

- v1.0 (2025-12-02): Initial dashboard release
  - 8 comprehensive dashboards
  - Full service coverage
  - Business and infrastructure metrics
  - SLO tracking
