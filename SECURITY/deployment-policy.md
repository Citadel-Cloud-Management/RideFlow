# RideFlow Deployment Security Policy

**Document Version:** 1.0
**Last Updated:** 2026-01-05
**Classification:** Internal
**Owner:** Platform Security Team

---

## 1. Overview

This document defines the security policies governing deployment operations for the RideFlow platform. All deployments must comply with these policies to maintain system integrity, security posture, and regulatory compliance.

---

## 2. Deployment Authorization Matrix

### 2.1 Environment Access Control

| Environment | Auto-Deploy | Manual Trigger | Required Approvals | Branch Restrictions |
|-------------|-------------|----------------|--------------------|--------------------|
| Development | Yes | No | 0 | `develop`, `feature/*` |
| Staging | Yes (main) | Yes (manual) | 1 (platform-team) | `main`, `develop` |
| Production | No | Yes (manual) | 2 (platform-leads) | `main` only |

### 2.2 Role-Based Deployment Permissions

| Role | Dev | Staging | Production | Rollback | Emergency |
|------|-----|---------|------------|----------|-----------|
| Developer | Deploy | Request | No | No | No |
| Senior Developer | Deploy | Deploy | Request | Dev/Staging | No |
| DevOps Engineer | Deploy | Deploy | Request | All | No |
| Platform Lead | Deploy | Deploy | Approve/Deploy | All | Yes |
| Platform Admin | Deploy | Deploy | Deploy | All | Yes |

---

## 3. Pre-Deployment Requirements

### 3.1 Mandatory Quality Gates

All deployments to staging and production must pass the following quality gates:

```yaml
# Reference: rideflow/.github/workflows/ci.yml
quality_gates:
  - lint:           # ESLint, Prettier, TypeScript checks
      status: required
      blocking: true

  - security:       # Trivy, npm audit
      status: required
      blocking: true
      severity_threshold: high

  - build:          # Compilation successful
      status: required
      blocking: true

  - test-backend:   # Unit and integration tests
      status: required
      coverage_threshold: 80%

  - test-frontend:  # UI component tests
      status: required
      coverage_threshold: 80%
```

### 3.2 Security Scanning Requirements

| Scan Type | Tool | Required For | Blocking Threshold |
|-----------|------|--------------|-------------------|
| SAST | CodeQL | All environments | Medium+ |
| Dependency | npm audit | All environments | High/Critical |
| Dependency | Snyk | All environments | High/Critical |
| Container | Trivy | Staging, Production | Critical |
| Container | Grype | Staging, Production | High |
| Secrets | Gitleaks | All environments | Any finding |
| Secrets | TruffleHog | All environments | Verified secrets |
| IaC | Checkov | Infrastructure changes | High |
| IaC | tfsec | Terraform changes | High |

### 3.3 Branch Protection Requirements

**Main Branch (Production Source):**
```yaml
# Reference: rideflow/.github/branch-protection.yml
protection:
  required_status_checks:
    strict: true
    contexts:
      - "lint"
      - "security"
      - "build"
      - "ci-gate"
      - "test-backend"
      - "test-frontend"

  required_signatures: true

  required_pull_request_reviews:
    dismiss_stale_reviews: true
    require_code_owner_reviews: true
    required_approving_review_count: 2
    require_last_push_approval: true

  enforce_admins: true
  allow_force_pushes: false
  allow_deletions: false
  required_linear_history: true
```

---

## 4. Container Image Security

### 4.1 Image Signing Policy

All container images deployed to staging and production MUST be cryptographically signed using Cosign with keyless OIDC authentication.

**Signing Process:**
```yaml
# Reference: rideflow/.github/workflows/cd-aws.yml (Lines 191-210)
signing:
  tool: cosign
  method: keyless_oidc
  oidc_issuer: https://token.actions.githubusercontent.com
  attestation:
    - sbom: spdx-json, cyclonedx-json
    - provenance: slsa-level-3
```

**Verification Process (Mandatory before deployment):**
```bash
cosign verify \
  --certificate-oidc-issuer=https://token.actions.githubusercontent.com \
  --certificate-identity-regexp="^https://github.com/rideflow/platform/.github/workflows/" \
  ${ECR_REGISTRY}/${SERVICE}:${VERSION}@${DIGEST}
```

### 4.2 Image Tag Policy

| Environment | Allowed Tags | Mutable Tags |
|-------------|--------------|--------------|
| Development | `*-dev`, `feature-*` | Yes |
| Staging | `v*.*.*`, SHA | No |
| Production | `v*.*.*`, SHA | No |

**Policy Enforcement:**
- `latest` tag is NEVER allowed in production
- All production images must use immutable SHA-based or semver tags
- Image digest verification is mandatory for production deployments

### 4.3 SBOM Requirements

All container images must have an attached Software Bill of Materials (SBOM):

```yaml
# Reference: rideflow/.github/workflows/cd-aws.yml (Lines 162-188)
sbom:
  formats:
    - spdx-json
    - cyclonedx-json
  generation_tool: syft
  attestation: actions/attest-sbom@v1
  retention: 90 days
```

---

## 5. Production Deployment Policy

### 5.1 Manual Approval Requirements

Production deployments require:
1. **CI Quality Gate Pass:** All CI checks must succeed
2. **Security Gate Pass:** No high/critical vulnerabilities
3. **Manual Approval:** Minimum 2 reviewers from `platform-leads` team
4. **Wait Timer:** 30-minute cooling period after approval
5. **Branch Restriction:** Only deployable from `main` branch
6. **Self-Review Prevention:** Author cannot approve their own deployment

**Azure DevOps Implementation:**
```yaml
# Reference: azure-pipelines-cd-prod.yml (Lines 49-67)
- stage: Approval
  jobs:
    - job: WaitForApproval
      pool: server
      steps:
        - task: ManualValidation@0
          inputs:
            timeoutInMinutes: 1440  # 24-hour approval window
            onTimeout: 'reject'
```

**GitHub Actions Implementation:**
```yaml
# Reference: rideflow/.github/workflows/cd.yml (Lines 368-379)
deploy-production:
  needs: [setup, build-images, security-gate]
  environment:
    name: production  # Requires environment protection rules
```

### 5.2 Deployment Strategies

| Strategy | Use Case | Rollback Time | Risk Level |
|----------|----------|---------------|------------|
| Rolling | Standard releases | 5-10 minutes | Low |
| Canary | Feature flags, A/B | 2-5 minutes | Very Low |
| Blue-Green | Major releases | <1 minute | Low |
| Recreate | Breaking changes | N/A (downtime) | High |

**Default Production Strategy: Canary**
```yaml
# Reference: azure-pipelines-release.yml
canary:
  increments: [25, 50, 100]
  analysis_duration: 10m
  rollback_on_failure: automatic
```

### 5.3 Change Windows

| Day | Time (UTC) | Deployment Type |
|-----|------------|-----------------|
| Monday-Thursday | 09:00-17:00 | Standard |
| Friday | 09:00-14:00 | Low-risk only |
| Saturday-Sunday | None | Emergency only |

**Emergency Deployment Criteria:**
- Security vulnerability (CVSS >= 9.0)
- Production outage
- Data integrity issue
- Regulatory requirement

---

## 6. Rollback Policy

### 6.1 Automatic Rollback Triggers

Deployments will automatically rollback when:
1. Health check failures exceed threshold (3 consecutive failures)
2. Error rate exceeds 5% during canary phase
3. P95 latency exceeds 2x baseline
4. Any service in `CrashLoopBackOff` state

### 6.2 Manual Rollback Authorization

| Rollback Scope | Authorization Required |
|----------------|----------------------|
| Single Service | DevOps Engineer |
| Service Group | Platform Lead |
| Full Platform | Platform Admin + Incident Commander |

### 6.3 Rollback Commands

```bash
# Single service rollback
kubectl rollout undo deployment/${SERVICE_NAME} -n rideflow

# Rollback to specific revision
kubectl rollout undo deployment/${SERVICE_NAME} -n rideflow --to-revision=${REVISION}

# Full namespace rollback
kubectl rollout undo deployment --all -n rideflow
```

---

## 7. Emergency Access Procedures

### 7.1 Break-Glass Access

In emergencies requiring immediate production access:

1. **Justification:** Documented incident with severity P1/P0
2. **Authorization:** Platform Admin approval via Slack/PagerDuty
3. **Audit:** All actions logged to CloudTrail and Audit Log
4. **Time-Limited:** Access revoked after 4 hours maximum
5. **Post-Incident:** Mandatory review within 24 hours

### 7.2 Emergency Deployment Bypass

Emergency deployments may bypass standard approval gates only when:
- P0/P1 incident is active
- Platform Admin provides explicit approval
- Deployment is to fix the active incident
- Changes are documented and reviewed post-deployment

---

## 8. Audit and Compliance

### 8.1 Deployment Audit Log

All deployments are logged with:
- Deployment ID and timestamp
- Initiator identity (IAM/GitHub actor)
- Approver identities
- Source commit SHA and branch
- Container image digests
- Deployment outcome (success/failure/rollback)

### 8.2 Compliance Requirements

| Standard | Requirement | Implementation |
|----------|-------------|----------------|
| SOC 2 | Separation of duties | Non-author approval |
| SOC 2 | Change management | Approval gates |
| PCI DSS | Secure deployment | Image signing |
| GDPR | Audit trail | CloudTrail logging |
| ISO 27001 | Access control | RBAC policies |

---

## 9. Policy Violations

### 9.1 Reporting

Policy violations should be reported to:
- Email: security@rideflow.io
- Slack: #platform-security
- PagerDuty: Platform Security Team

### 9.2 Consequences

| Violation Type | First Occurrence | Repeat Occurrence |
|----------------|------------------|-------------------|
| Bypassing approval | Warning + review | Access revocation |
| Deploying unsigned images | Pipeline blocked | N/A (automated) |
| Self-approval attempt | Warning | Access suspension |
| Unauthorized environment access | Investigation | Access revocation |

---

## 10. Document Control

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-01-05 | Agent 09 | Initial policy document |

**Review Schedule:** Quarterly
**Next Review:** 2026-04-05
