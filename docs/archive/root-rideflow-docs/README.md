# RideFlow - World-Class Ride-Hailing Platform

<p align="center">
  <strong>Next-Generation Mobility Platform Competing with Global Market Leaders</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Version-2.0.0-blue" alt="Version">
  <img src="https://img.shields.io/badge/License-Proprietary-red" alt="License">
  <img src="https://img.shields.io/badge/Platform-iOS%20%7C%20Android%20%7C%20Web-green" alt="Platform">
  <img src="https://img.shields.io/badge/Cloud-AWS-orange" alt="Cloud">
  <img src="https://img.shields.io/badge/Security-100%2F100-brightgreen" alt="Security Score">
  <img src="https://img.shields.io/badge/Tests-450%2B-success" alt="Tests">
</p>

---

## Table of Contents

- [Executive Summary](#executive-summary)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Microservices](#microservices)
- [Quick Start](#quick-start)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security & Compliance](#security--compliance)
- [Documentation](#documentation)

---

## Executive Summary

RideFlow is a comprehensive ride-hailing platform designed to capture market share in the rapidly growing global mobility market, projected to reach **$342.07 billion by 2030** with a **16.61% CAGR**.

### Key Metrics

| Metric | Value |
|--------|-------|
| **Microservices** | 20 production-ready services |
| **Security Score** | 100/100 |
| **Test Coverage** | 450+ E2E tests |
| **GDPR Compliance** | Full (Articles 17 & 20) |
| **Cloud Platform** | AWS (EKS, RDS, ElastiCache) |

---

## Tech Stack

### Backend Services (All TypeScript/Node.js)

| Category | Technology | Version |
|----------|------------|---------|
| Runtime | Node.js | 20 LTS |
| Language | TypeScript | 5.x |
| Framework | Express.js | 4.x |
| ORM | Prisma | 5.x |
| Validation | Zod | 3.x |
| WebSocket | Socket.IO | 4.x |

### Frontend Applications

| Application | Technology | Purpose |
|-------------|------------|---------|
| Mobile App | Flutter 3.16+ | Rider & Driver interfaces |
| Web App | React 18 + Next.js 14 | Admin portal, dashboards |

### Cloud Infrastructure (AWS)

| Component | AWS Service |
|-----------|-------------|
| Container Orchestration | EKS (Kubernetes) |
| Database | RDS (PostgreSQL) |
| Cache | ElastiCache (Redis) |
| Message Queue | MSK (Kafka) |
| Load Balancer | ALB + WAF |
| CDN | CloudFront |
| CI/CD | GitHub Actions |

---

## Project Structure

```
rideflow/
â”œâ”€â”€ apps/
â”‚   â”œâ”€â”€ mobile-app/          # Flutter mobile application
â”‚   â””â”€â”€ web-app/             # React/Next.js web application
â”œâ”€â”€ backend/
â”‚   â””â”€â”€ services/            # 20 Microservices
â”‚       â”œâ”€â”€ api-gateway/
â”‚       â”œâ”€â”€ auth-service/
â”‚       â”œâ”€â”€ user-service/
â”‚       â”œâ”€â”€ driver-service/
â”‚       â”œâ”€â”€ ride-service/
â”‚       â”œâ”€â”€ payment-service/
â”‚       â”œâ”€â”€ matching-service/
â”‚       â”œâ”€â”€ pricing-service/
â”‚       â”œâ”€â”€ notification-service/
â”‚       â”œâ”€â”€ safety-service/
â”‚       â”œâ”€â”€ loyalty-service/
â”‚       â”œâ”€â”€ subscription-service/
â”‚       â”œâ”€â”€ admin-service/
â”‚       â”œâ”€â”€ ai-service/
â”‚       â”œâ”€â”€ analytics-service/
â”‚       â”œâ”€â”€ fraud-service/
â”‚       â”œâ”€â”€ maps-service/
â”‚       â”œâ”€â”€ pooling-service/
â”‚       â”œâ”€â”€ negotiation-service/
â”‚       â”œâ”€â”€ driver-finance-service/
â”‚       â””â”€â”€ sustainability-service/
â”œâ”€â”€ infrastructure/
â”‚   â”œâ”€â”€ terraform-aws/       # AWS IaC
â”‚   â””â”€â”€ kubernetes-aws/      # K8s manifests
â”œâ”€â”€ tests/
â”‚   â”œâ”€â”€ e2e/                 # API E2E tests
â”‚   â”œâ”€â”€ e2e-ui/              # UI E2E tests
â”‚   â””â”€â”€ load/                # Load tests
â””â”€â”€ docs/                    # Documentation
```

---

## Microservices

| Service | Port | Description |
|---------|------|-------------|
| api-gateway | 3000 | Central routing, auth, rate limiting |
| auth-service | 3001 | JWT, OAuth (Google, Apple, Facebook) |
| user-service | 3002 | User profiles, GDPR, preferences |
| driver-service | 3003 | Driver onboarding, documents |
| ride-service | 3004 | Ride lifecycle, tracking |
| payment-service | 3005 | Stripe, wallets, refunds |
| matching-service | 3006 | Driver-rider matching |
| pricing-service | 3007 | Dynamic pricing, surge |
| notification-service | 3008 | Push, SMS, email |
| safety-service | 3009 | SOS, emergency contacts |
| loyalty-service | 3010 | Points, rewards |
| subscription-service | 3011 | Monthly plans |
| admin-service | 3012 | Admin operations |
| ai-service | 3013 | Demand prediction |
| analytics-service | 3014 | Metrics, reporting |
| fraud-service | 3015 | Fraud detection |
| maps-service | 3016 | Geocoding, directions |
| pooling-service | 3017 | Ride pooling |
| negotiation-service | 3018 | Fare negotiation |
| driver-finance-service | 3019 | Driver earnings |
| sustainability-service | 3020 | Carbon tracking |

---

## Quick Start

```bash
# Clone the repository
git clone https://github.com/oks-citadel/Ride-Hailing-Platform.git
cd Ride-Hailing-Platform/rideflow

# Install dependencies
pnpm install

# Start infrastructure
docker-compose up -d

# Start services
pnpm dev
```

---

## Testing

```bash
pnpm test:e2e              # All E2E tests
pnpm test:e2e:auth         # Authentication
pnpm test:e2e:gdpr         # GDPR compliance
pnpm test:e2e:security     # Security tests
```

---

## Deployment

```bash
# AWS Infrastructure
cd infrastructure/terraform-aws
terraform init && terraform apply

# Kubernetes
kubectl apply -k infrastructure/kubernetes-aws/overlays/production
```

---

## Security & Compliance

**Security Score: 100/100**

- GDPR (Articles 17 & 20) - Full compliance
- PCI DSS Level 1 (via Stripe)
- SOC 2 Type II ready
- HIPAA ready

---

## Documentation

| Document | Path |
|----------|------|
| Architecture | [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) |
| API Reference | [docs/api/README.md](docs/api/README.md) |
| Development | [docs/guides/DEVELOPMENT_SETUP.md](docs/guides/DEVELOPMENT_SETUP.md) |
| Deployment | [docs/runbooks/DEPLOYMENT_RUNBOOK.md](docs/runbooks/DEPLOYMENT_RUNBOOK.md) |

---

## License

Proprietary - All Rights Reserved

---

<p align="center">
  <strong>RideFlow Platform v2.0.0 | December 2025</strong>
</p>
