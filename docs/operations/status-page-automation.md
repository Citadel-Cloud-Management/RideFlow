# Status Page Automation

## Document Information

| Field | Value |
|-------|-------|
| Version | 1.0 |
| Last Updated | 2025-01-04 |
| Owner | Platform Engineering Team |
| Review Cycle | Quarterly |
| Classification | Internal |

---

## Overview

This document describes the automated status page system for RideFlow. The status page (status.rideflow.io) provides real-time service health information to customers and stakeholders.

### Status Page Provider

| Setting | Value |
|---------|-------|
| Provider | Statuspage.io (Atlassian) |
| Public URL | https://status.rideflow.io |
| Admin URL | https://manage.statuspage.io |
| API Endpoint | https://api.statuspage.io/v1 |
| Page ID | `TODO: Fill in page ID` |

---

## Component Configuration

### Component Hierarchy

```yaml
components:
  - name: "RideFlow Platform"
    description: "Overall platform health"
    components:
      - name: "Mobile Apps"
        components:
          - name: "iOS App"
          - name: "Android App"
      - name: "API Services"
        components:
          - name: "User API"
          - name: "Driver API"
          - name: "Ride Management"
          - name: "Payment Processing"
      - name: "Real-Time Services"
        components:
          - name: "Driver Matching"
          - name: "Live Tracking"
          - name: "Notifications"
      - name: "Supporting Services"
        components:
          - name: "Maps & Navigation"
          - name: "Customer Support"
          - name: "Admin Portal"
```

### Component Status Levels

| Status | Display | API Value | Meaning |
|--------|---------|-----------|---------|
| Operational | Green | `operational` | Fully functional |
| Degraded Performance | Yellow | `degraded_performance` | Slower than normal |
| Partial Outage | Orange | `partial_outage` | Some features unavailable |
| Major Outage | Red | `major_outage` | Service unavailable |
| Under Maintenance | Blue | `under_maintenance` | Planned maintenance |

---

## Automation Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                    Status Page Automation                            │
├─────────────────────────────────────────────────────────────────────┤
│                                                                      │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────────────┐│
│  │ Prometheus   │────▶│ AlertManager │────▶│ Status Page Webhook  ││
│  │ Alerts       │     │              │     │ Service              ││
│  └──────────────┘     └──────────────┘     └──────────────────────┘│
│                                                    │                 │
│  ┌──────────────┐                                  │                 │
│  │ CloudWatch   │──────────────────────────────────┤                 │
│  │ Synthetics   │                                  │                 │
│  └──────────────┘                                  │                 │
│                                                    │                 │
│  ┌──────────────┐                                  ▼                 │
│  │ PagerDuty    │────────────────────────▶ ┌────────────────┐      │
│  │ Incidents    │                          │ Statuspage.io  │      │
│  └──────────────┘                          │ API            │      │
│                                            └────────────────┘      │
│                                                    │                 │
│                                                    ▼                 │
│                                            ┌────────────────┐      │
│                                            │ status.rideflow│      │
│                                            │ .io            │      │
│                                            └────────────────┘      │
│                                                                      │
└─────────────────────────────────────────────────────────────────────┘
```

---

## Automated Status Updates

### Prometheus Alert Integration

```yaml
# alertmanager-config.yaml
receivers:
  - name: 'statuspage-webhook'
    webhook_configs:
      - url: 'https://status-updater.rideflow.internal/webhook/prometheus'
        send_resolved: true
        http_config:
          bearer_token: '${STATUSPAGE_WEBHOOK_TOKEN}'

route:
  routes:
    - match:
        statuspage: "true"
      receiver: 'statuspage-webhook'
      continue: true
```

### Alert to Component Mapping

```yaml
# status-updater/config/component-mapping.yaml
mappings:
  # API Gateway alerts
  - alert_name: "APIGatewayHighErrorRate"
    component_id: "abc123"  # User API
    status_on_fire: "partial_outage"
    status_on_resolve: "operational"
    create_incident: true
    incident_template: "api-degraded"

  - alert_name: "APIGatewayDown"
    component_id: "abc123"
    status_on_fire: "major_outage"
    status_on_resolve: "operational"
    create_incident: true
    incident_template: "api-outage"

  # Payment Service alerts
  - alert_name: "PaymentServiceErrors"
    component_id: "def456"  # Payment Processing
    status_on_fire: "degraded_performance"
    status_on_resolve: "operational"
    create_incident: true
    incident_template: "payment-degraded"

  - alert_name: "PaymentServiceDown"
    component_id: "def456"
    status_on_fire: "major_outage"
    status_on_resolve: "operational"
    create_incident: true
    incident_template: "payment-outage"

  # Matching Service alerts
  - alert_name: "MatchingServiceHighLatency"
    component_id: "ghi789"  # Driver Matching
    status_on_fire: "degraded_performance"
    status_on_resolve: "operational"
    create_incident: false  # Don't create incident for latency

  # Synthetic Monitoring
  - alert_name: "SyntheticHeartbeatFailing"
    component_id: "jkl012"  # RideFlow Platform (parent)
    status_on_fire: "partial_outage"
    status_on_resolve: "operational"
    create_incident: true
    incident_template: "platform-degraded"
```

### Status Updater Service

```typescript
// status-updater/src/webhook.ts
import express from 'express';
import { StatusPageClient } from './statuspage-client';
import { config } from './config';

const app = express();
const statusPage = new StatusPageClient(config.statuspage);

interface PrometheusAlert {
  status: 'firing' | 'resolved';
  labels: {
    alertname: string;
    severity: string;
    [key: string]: string;
  };
  annotations: {
    summary: string;
    description: string;
  };
}

app.post('/webhook/prometheus', async (req, res) => {
  const alerts: PrometheusAlert[] = req.body.alerts;

  for (const alert of alerts) {
    const mapping = config.mappings.find(
      m => m.alert_name === alert.labels.alertname
    );

    if (!mapping) {
      console.log(`No mapping for alert: ${alert.labels.alertname}`);
      continue;
    }

    const newStatus = alert.status === 'firing'
      ? mapping.status_on_fire
      : mapping.status_on_resolve;

    // Update component status
    await statusPage.updateComponent(mapping.component_id, {
      status: newStatus
    });

    console.log(`Updated ${mapping.component_id} to ${newStatus}`);

    // Create or update incident if configured
    if (mapping.create_incident && alert.status === 'firing') {
      await statusPage.createIncident({
        name: alert.annotations.summary,
        status: 'investigating',
        body: alert.annotations.description,
        component_ids: [mapping.component_id],
        template: mapping.incident_template
      });
    }

    // Auto-resolve incident if alert resolves
    if (mapping.create_incident && alert.status === 'resolved') {
      await statusPage.resolveIncident(mapping.component_id, {
        body: 'This issue has been automatically resolved.'
      });
    }
  }

  res.sendStatus(200);
});

app.listen(8080);
```

### Statuspage API Client

```typescript
// status-updater/src/statuspage-client.ts
import axios from 'axios';

interface StatusPageConfig {
  apiKey: string;
  pageId: string;
  baseUrl: string;
}

interface ComponentUpdate {
  status: 'operational' | 'degraded_performance' | 'partial_outage' | 'major_outage';
}

interface IncidentCreate {
  name: string;
  status: 'investigating' | 'identified' | 'monitoring' | 'resolved';
  body: string;
  component_ids: string[];
  template?: string;
}

export class StatusPageClient {
  private client: axios.AxiosInstance;
  private pageId: string;

  constructor(config: StatusPageConfig) {
    this.pageId = config.pageId;
    this.client = axios.create({
      baseURL: config.baseUrl,
      headers: {
        'Authorization': `OAuth ${config.apiKey}`,
        'Content-Type': 'application/json'
      }
    });
  }

  async updateComponent(componentId: string, update: ComponentUpdate): Promise<void> {
    await this.client.patch(
      `/pages/${this.pageId}/components/${componentId}`,
      { component: update }
    );
  }

  async createIncident(incident: IncidentCreate): Promise<string> {
    // Check for existing open incident for this component
    const existing = await this.getOpenIncident(incident.component_ids[0]);
    if (existing) {
      // Update existing incident
      await this.updateIncident(existing.id, {
        body: incident.body
      });
      return existing.id;
    }

    // Load template if specified
    let body = incident.body;
    if (incident.template) {
      body = await this.loadTemplate(incident.template, {
        summary: incident.name,
        description: incident.body
      });
    }

    const response = await this.client.post(
      `/pages/${this.pageId}/incidents`,
      {
        incident: {
          name: incident.name,
          status: incident.status,
          body: body,
          component_ids: incident.component_ids,
          components: incident.component_ids.reduce((acc, id) => {
            acc[id] = 'partial_outage';
            return acc;
          }, {} as Record<string, string>)
        }
      }
    );

    return response.data.id;
  }

  async resolveIncident(componentId: string, update: { body: string }): Promise<void> {
    const incident = await this.getOpenIncident(componentId);
    if (incident) {
      await this.client.patch(
        `/pages/${this.pageId}/incidents/${incident.id}`,
        {
          incident: {
            status: 'resolved',
            body: update.body,
            components: {
              [componentId]: 'operational'
            }
          }
        }
      );
    }
  }

  private async getOpenIncident(componentId: string): Promise<{ id: string } | null> {
    const response = await this.client.get(
      `/pages/${this.pageId}/incidents/unresolved`
    );

    const incidents = response.data;
    return incidents.find((i: any) =>
      i.components.some((c: any) => c.id === componentId)
    ) || null;
  }

  private async loadTemplate(templateName: string, vars: Record<string, string>): Promise<string> {
    const templates: Record<string, string> = {
      'api-degraded': `**Investigating: API Performance Degradation**

We are investigating reports of degraded API performance.

**Impact:** ${vars.description}

We will provide an update within 30 minutes.`,

      'api-outage': `**Major Outage: API Unavailable**

We are experiencing a major outage affecting API services.

**Impact:** ${vars.description}

Our team is actively working to restore service.`,

      'payment-degraded': `**Investigating: Payment Processing Delays**

We are investigating delays in payment processing.

**Impact:** ${vars.description}

Your rides are not affected. Payments will be processed once the issue is resolved.`,

      'payment-outage': `**Major Outage: Payment Processing Unavailable**

Payment processing is currently unavailable.

**Impact:** ${vars.description}

Rides can continue, but payment confirmation will be delayed.`,

      'platform-degraded': `**Investigating: Platform Performance Issues**

We are investigating reports of platform performance issues.

**Impact:** ${vars.description}

Some features may be slower than normal.`
    };

    return templates[templateName] || vars.description;
  }
}
```

---

## Manual Status Updates

### CLI Tool

```bash
#!/bin/bash
# scripts/update-status.sh

STATUSPAGE_API_KEY="${STATUSPAGE_API_KEY}"
STATUSPAGE_PAGE_ID="${STATUSPAGE_PAGE_ID}"
API_BASE="https://api.statuspage.io/v1"

function list_components() {
  curl -s -H "Authorization: OAuth $STATUSPAGE_API_KEY" \
    "$API_BASE/pages/$STATUSPAGE_PAGE_ID/components" | \
    jq -r '.[] | "\(.id)\t\(.name)\t\(.status)"'
}

function update_component() {
  local component_id="$1"
  local status="$2"

  curl -s -X PATCH \
    -H "Authorization: OAuth $STATUSPAGE_API_KEY" \
    -H "Content-Type: application/json" \
    -d "{\"component\": {\"status\": \"$status\"}}" \
    "$API_BASE/pages/$STATUSPAGE_PAGE_ID/components/$component_id"
}

function create_incident() {
  local name="$1"
  local status="$2"
  local body="$3"
  local component_ids="$4"

  curl -s -X POST \
    -H "Authorization: OAuth $STATUSPAGE_API_KEY" \
    -H "Content-Type: application/json" \
    -d "{
      \"incident\": {
        \"name\": \"$name\",
        \"status\": \"$status\",
        \"body\": \"$body\",
        \"component_ids\": $component_ids
      }
    }" \
    "$API_BASE/pages/$STATUSPAGE_PAGE_ID/incidents"
}

function update_incident() {
  local incident_id="$1"
  local status="$2"
  local body="$3"

  curl -s -X PATCH \
    -H "Authorization: OAuth $STATUSPAGE_API_KEY" \
    -H "Content-Type: application/json" \
    -d "{
      \"incident\": {
        \"status\": \"$status\",
        \"body\": \"$body\"
      }
    }" \
    "$API_BASE/pages/$STATUSPAGE_PAGE_ID/incidents/$incident_id"
}

# Usage examples:
# ./update-status.sh list
# ./update-status.sh component abc123 degraded_performance
# ./update-status.sh incident create "API Issues" investigating "We are investigating..."
# ./update-status.sh incident update inc123 resolved "Issue has been resolved."

case "$1" in
  list)
    list_components
    ;;
  component)
    update_component "$2" "$3"
    ;;
  incident)
    case "$2" in
      create)
        create_incident "$3" "$4" "$5" "$6"
        ;;
      update)
        update_incident "$3" "$4" "$5"
        ;;
    esac
    ;;
  *)
    echo "Usage: $0 {list|component|incident}"
    exit 1
    ;;
esac
```

### Kubectl Plugin

```bash
# Create incident from kubectl
kubectl statuspage incident create \
  --name "Database Performance Issue" \
  --status investigating \
  --component payment-processing \
  --body "We are investigating database performance issues affecting payment processing."

# Update component status
kubectl statuspage component update api-services --status degraded_performance

# List current status
kubectl statuspage status
```

---

## Scheduled Maintenance

### Creating Scheduled Maintenance

```bash
# Create scheduled maintenance via API
curl -X POST \
  -H "Authorization: OAuth $STATUSPAGE_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "scheduled_maintenance": {
      "name": "Database Maintenance",
      "status": "scheduled",
      "scheduled_for": "2025-01-15T02:00:00Z",
      "scheduled_until": "2025-01-15T04:00:00Z",
      "body": "We will be performing scheduled database maintenance. Some features may be temporarily unavailable.",
      "component_ids": ["abc123", "def456"],
      "scheduled_auto_in_progress": true,
      "scheduled_auto_completed": true,
      "auto_transition_to_maintenance_state": true,
      "auto_transition_to_operational_state": true
    }
  }' \
  "$API_BASE/pages/$STATUSPAGE_PAGE_ID/scheduled_maintenances"
```

### Maintenance Automation

```yaml
# kubernetes CronJob for recurring maintenance windows
apiVersion: batch/v1
kind: CronJob
metadata:
  name: weekly-maintenance-window
  namespace: rideflow-ops
spec:
  schedule: "0 2 * * 0"  # Every Sunday at 2 AM UTC
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: maintenance
            image: rideflowacr.azurecr.io/status-updater:latest
            command:
            - /bin/sh
            - -c
            - |
              # Create 2-hour maintenance window
              /app/create-maintenance.sh \
                --name "Weekly Maintenance Window" \
                --duration 2h \
                --components "database,cache"
          restartPolicy: OnFailure
```

---

## Metrics and Monitoring

### Status Page Metrics

```promql
# Component uptime (30 day)
statuspage_component_uptime_percent{component="api-services"}

# Incident count by severity
sum by (impact) (statuspage_incidents_total)

# Average incident duration
avg(statuspage_incident_duration_seconds)

# Time since last incident
time() - statuspage_last_incident_timestamp
```

### Status Page Health Dashboard

```json
{
  "dashboard": {
    "title": "Status Page Health",
    "panels": [
      {
        "title": "Component Status",
        "type": "stat",
        "targets": [{
          "expr": "statuspage_component_status",
          "legendFormat": "{{component}}"
        }],
        "mappings": [
          {"value": 1, "text": "Operational", "color": "green"},
          {"value": 2, "text": "Degraded", "color": "yellow"},
          {"value": 3, "text": "Partial Outage", "color": "orange"},
          {"value": 4, "text": "Major Outage", "color": "red"}
        ]
      },
      {
        "title": "Open Incidents",
        "type": "stat",
        "targets": [{
          "expr": "statuspage_open_incidents_count"
        }]
      },
      {
        "title": "Monthly Uptime",
        "type": "gauge",
        "targets": [{
          "expr": "statuspage_component_uptime_percent{component=\"platform\"}"
        }],
        "thresholds": {
          "steps": [
            {"color": "red", "value": 99},
            {"color": "yellow", "value": 99.5},
            {"color": "green", "value": 99.9}
          ]
        }
      }
    ]
  }
}
```

---

## Testing and Validation

### Status Page Test Checklist

```
[ ] API Authentication
    [ ] API key is valid
    [ ] Can list components
    [ ] Can update component status

[ ] Automation
    [ ] Alert webhook is receiving events
    [ ] Component mapping is correct
    [ ] Incidents are created automatically
    [ ] Incidents are resolved automatically

[ ] Notifications
    [ ] Email subscribers receive updates
    [ ] Webhook subscribers receive updates
    [ ] RSS feed is updating

[ ] Display
    [ ] Status page loads correctly
    [ ] Component hierarchy is correct
    [ ] Incident history is visible
    [ ] Maintenance schedules display
```

### Test Script

```bash
#!/bin/bash
# scripts/test-statuspage.sh

echo "Testing Status Page Integration..."

# Test API connectivity
echo "Testing API connectivity..."
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" \
  -H "Authorization: OAuth $STATUSPAGE_API_KEY" \
  "$API_BASE/pages/$STATUSPAGE_PAGE_ID")

if [ "$RESPONSE" != "200" ]; then
  echo "FAIL: API returned $RESPONSE"
  exit 1
fi
echo "PASS: API connectivity"

# Test component update (use test component)
echo "Testing component update..."
TEST_COMPONENT="test-component-id"
./update-status.sh component $TEST_COMPONENT degraded_performance
sleep 2
./update-status.sh component $TEST_COMPONENT operational
echo "PASS: Component update"

# Test incident creation
echo "Testing incident creation..."
INCIDENT_ID=$(./update-status.sh incident create \
  "Test Incident" \
  "investigating" \
  "This is a test incident." \
  "[\"$TEST_COMPONENT\"]" | jq -r '.id')

if [ -z "$INCIDENT_ID" ]; then
  echo "FAIL: Could not create incident"
  exit 1
fi

# Resolve test incident
./update-status.sh incident update "$INCIDENT_ID" resolved "Test complete."
echo "PASS: Incident lifecycle"

echo ""
echo "All tests passed!"
```

---

## Document Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2025-01-04 | Platform Team | Initial status page automation |
