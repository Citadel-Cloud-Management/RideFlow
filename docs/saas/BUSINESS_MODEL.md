# RideFlow SaaS Business Model

> Version 1.0 | Pre-Launch | Target: B2B2C Ride-Hailing Platform-as-a-Service

## Executive Summary

RideFlow is a **white-label ride-hailing Platform-as-a-Service (PaaS)** targeting
transportation companies, municipalities, corporate fleets, and regional ride-hailing
operators who want Uber/Lyft-grade technology without building from scratch.

**Business Model**: B2B2C SaaS with usage-based pricing overlay
**GTM Motion**: Product-Led Growth (PLG) with sales-assisted enterprise tier

---

## Business Model Canvas

### 1. Value Proposition

| Segment | Value |
|---------|-------|
| Regional operators | Launch a ride-hailing platform in weeks, not years. No $50M+ tech build required |
| Corporate fleets | Managed employee transportation with compliance, cost controls, and analytics |
| Municipalities | Public transit + on-demand ride integration with accessibility compliance |
| Logistics companies | Last-mile delivery orchestration using the same driver matching + routing engine |

**Core differentiators**:
- 19 production-ready microservices vs. monolith competitors
- Multi-payment gateway (Stripe, PayPal, Braintree, Paystack, Flutterwave) — global day-one
- AI-powered matching, surge pricing, fraud detection, demand forecasting
- White-label: full brand customization (apps, web, emails)
- Compliance-ready: SOC2, GDPR, PCI-DSS, HIPAA (for medical transport)

### 2. Customer Segments (ICP)

| Tier | ICP | Deal Size | Volume |
|------|-----|-----------|--------|
| **Startup** | Solo founders launching ride-hailing in emerging markets | $99-299/mo | High volume, self-serve |
| **Growth** | Regional operators (5-50 employees) scaling operations | $499-1,499/mo | Medium volume |
| **Enterprise** | Corporate fleets, municipalities, logistics companies | $2,500-25,000+/mo | Low volume, high ACV |

### 3. Revenue Streams

| Stream | Model | % of Revenue (Mature) |
|--------|-------|----------------------|
| Platform subscription | Tiered monthly/annual | 45% |
| Per-ride transaction fee | $0.05-0.25 per completed ride | 30% |
| Payment processing markup | 0.5% on payment volume | 10% |
| Add-on modules | AI features, advanced analytics, compliance packs | 10% |
| Professional services | Custom integrations, onboarding, training | 5% |

### 4. Pricing Strategy

#### Tier Structure

| | Starter | Growth | Enterprise |
|--|---------|--------|------------|
| **Price** | $99/mo | $499/mo | Custom ($2,500+/mo) |
| **Rides/mo** | 1,000 included | 10,000 included | Unlimited |
| **Overage** | $0.15/ride | $0.08/ride | Negotiated |
| **Drivers** | 25 | 250 | Unlimited |
| **Apps** | Rider web only | Rider + Driver web | Full suite + mobile |
| **Payment gateways** | Stripe only | Stripe + 1 other | All 5 gateways |
| **Analytics** | Basic dashboard | Advanced + exports | Custom BI + API |
| **Support** | Community | Email (48h SLA) | Dedicated CSM + Slack |
| **AI features** | — | Surge pricing | Full AI suite |
| **Compliance** | — | GDPR | SOC2 + HIPAA + PCI |
| **White-label** | Partial | Full | Full + custom domain |
| **API access** | Read-only | Full CRUD | Full + webhooks |
| **SLA** | 99.5% | 99.9% | 99.99% |

#### Usage-Based Overlay
- Per-ride fee beyond tier inclusion
- Per-notification (SMS/push) beyond 10K/mo
- Storage beyond 10GB (Starter), 100GB (Growth), 1TB (Enterprise)
- API calls beyond tier limits

### 5. Unit Economics Targets

| Metric | Target (Month 12) | Target (Month 24) |
|--------|-------------------|-------------------|
| CAC (blended) | $150 | $120 |
| LTV (blended) | $3,600 | $7,200 |
| LTV:CAC ratio | 24:1 | 60:1 |
| Gross margin | 75% | 82% |
| Net revenue retention | 110% | 125% |
| Monthly churn | <5% | <3% |
| Payback period | 2 months | 1.5 months |
| ARPU | $300/mo | $500/mo |

### 6. Competitive Positioning

| Competitor | Weakness RideFlow Exploits |
|-----------|---------------------------|
| Building from scratch | 18-24 month build vs. RideFlow's 2-week launch |
| Uber/Lyft white-label | They don't offer white-label. Period. |
| Onde / inDrive clones | Monolith architecture, limited payment gateways, no AI |
| Yandex Go Platform | Geo-restricted, vendor lock-in |
| Custom dev agencies | $200K-$2M cost, ongoing maintenance burden |

### 7. Channels

- **PLG funnel**: Free trial (14 days) → Starter → Growth → Enterprise
- **Content/SEO**: "How to start a ride-hailing business" guides, comparison pages
- **Developer community**: Open-source components, API docs, tutorials
- **Partnerships**: Payment processors (Stripe/Paystack referrals), cloud marketplaces (AWS/Azure)
- **Outbound sales**: Enterprise accounts via LinkedIn, industry events

### 8. Key Resources

- 19-microservice platform (core IP)
- AI/ML models (matching, pricing, fraud)
- Multi-cloud infrastructure (AWS primary)
- Developer team (engineering velocity)

### 9. Regulatory/Compliance Posture

| Framework | Status | Applicability |
|-----------|--------|--------------|
| SOC 2 Type II | In progress | All tiers (Enterprise required) |
| GDPR | Implemented | EU customers |
| PCI-DSS | Via Stripe tokenization | All payment processing |
| HIPAA | Available | Medical transport vertical |
| CCPA/CPRA | Implemented | California customers |
| ADA/WCAG 2.1 AA | Implemented | US accessibility compliance |

---

## Go-to-Market Timeline

| Phase | Timeline | Milestone |
|-------|----------|-----------|
| MVP Launch | Weeks 1-2 | Core platform + Stripe billing + landing page |
| First Paying Customer | Week 3-4 | Starter tier conversion from beta users |
| Product-Market Fit | Months 2-3 | 10 paying customers, <5% monthly churn |
| Growth Phase | Months 4-6 | 50 customers, Enterprise tier launched |
| Scale Phase | Months 7-12 | 200 customers, $50K MRR |
