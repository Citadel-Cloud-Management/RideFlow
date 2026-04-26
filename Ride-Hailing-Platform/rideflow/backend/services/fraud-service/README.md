# RideFlow Fraud Detection Service

Real-time fraud detection system with ML-powered anomaly detection for the RideFlow ride-hailing platform.

## Features

- **Multi-Layer Detection**
  - Payment fraud detection
  - Account fraud detection (fake accounts, multi-accounting)
  - Trip fraud detection (GPS spoofing, fake trips, collusion)
  - Promo abuse detection

- **ML-Powered Anomaly Detection**
  - Isolation Forest algorithm
  - Autoencoder-based detection
  - Feature extraction for different event types

- **Configurable Rule Engine**
  - Business rules with priority-based execution
  - Multiple action types (alert, block, review, notify)
  - Dynamic rule management

- **Real-time Risk Scoring**
  - Weighted scoring from multiple detectors
  - User behavior profiling
  - Confidence calculation

- **Alert Management**
  - Severity-based escalation
  - Alert grouping into cases
  - Integration with notification service

## Architecture

```
├── src/
│   ├── detectors/          # Fraud detection modules
│   ├── ml/                 # Machine learning models
│   ├── rules/              # Rule engine
│   ├── scoring/            # Risk scoring
│   ├── alerts/             # Alert management
│   ├── events/             # Event processing pipeline
│   ├── api/                # REST API
│   ├── types/              # TypeScript types
│   └── utils/              # Utilities
```

## Installation

```bash
npm install
```

## Configuration

Copy `.env.example` to `.env` and configure:

```bash
cp .env.example .env
```

## Development

```bash
npm run dev
```

## Production

```bash
npm run build
npm start
```

## API Endpoints

### Alerts
- `GET /api/alerts` - Get active alerts
- `GET /api/alerts/:alertId` - Get specific alert
- `PATCH /api/alerts/:alertId` - Update alert status
- `GET /api/alerts/entity/:entityId` - Get alerts by entity
- `GET /api/alerts/stats` - Get alert statistics

### Cases
- `POST /api/cases` - Create fraud case
- `GET /api/cases` - Get active cases
- `GET /api/cases/:caseId` - Get specific case
- `PATCH /api/cases/:caseId` - Update case

### Risk Assessment
- `GET /api/risk/user/:userId` - Get user risk profile
- `GET /api/risk/trends` - Get risk trends

### Rules
- `GET /api/rules` - Get all rules
- `POST /api/rules` - Add new rule
- `PUT /api/rules/:ruleId` - Update rule
- `DELETE /api/rules/:ruleId` - Delete rule

### Dashboard
- `GET /api/dashboard/stats` - Get dashboard statistics

## Event Processing

The service consumes events from Kafka topics:
- `payment-events`
- `trip-events`
- `account-events`
- `promo-events`

## ML Model Training

```bash
npm run train-model
```

## Docker

Build:
```bash
docker build -t fraud-service .
```

Run:
```bash
docker run -p 3000:3000 --env-file .env fraud-service
```

## License

Private - RideFlow Platform
