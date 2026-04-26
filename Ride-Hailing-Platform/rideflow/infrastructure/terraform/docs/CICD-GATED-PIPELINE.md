# RideFlow Terraform CI/CD Pipeline - Gated Dev-Production Architecture

## Overview

This document describes the strictly gated Terraform CI/CD pipeline where:
- **Dev environment is used ONLY for validation** (no live resource deployment)
- **Production is the ONLY environment allowed to deploy live resources**
- **Production deployment is IMPOSSIBLE unless Dev is fully validated**
- **Any Dev failure triggers automatic remediation**

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                           RIDEFLOW TERRAFORM CI/CD PIPELINE                             │
├─────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                         │
│  ┌─────────────────────────────────────────────────────────────────────────────────┐   │
│  │                         STAGE 1: DEV VALIDATION                                  │   │
│  │                         (NO TERRAFORM APPLY)                                     │   │
│  │                                                                                  │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │   │
│  │  │   Syntax     │  │   Security   │  │    Plan      │  │    Cost      │        │   │
│  │  │   & Format   │──│    Scan      │──│  Generation  │──│  Estimation  │        │   │
│  │  │   Check      │  │  (tfsec,     │  │  (-refresh=  │  │  (Infracost) │        │   │
│  │  │              │  │   checkov,   │  │   false)     │  │              │        │   │
│  │  │              │  │   trivy)     │  │              │  │              │        │   │
│  │  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘        │   │
│  │         │                 │                 │                 │                 │   │
│  │         ▼                 ▼                 ▼                 ▼                 │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │   │
│  │  │   Provider   │  │   Secrets    │  │    Policy    │  │  Destructive │        │   │
│  │  │    Lock      │  │  Detection   │  │  Compliance  │  │   Change     │        │   │
│  │  │   (.hcl)     │  │  (Gitleaks)  │  │    (OPA)     │  │   Analysis   │        │   │
│  │  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘        │   │
│  │                                                                                  │   │
│  │                              ▼                                                   │   │
│  │                    ┌────────────────────┐                                       │   │
│  │                    │  READINESS VERDICT │                                       │   │
│  │                    │    PASS / FAIL     │                                       │   │
│  │                    └────────────────────┘                                       │   │
│  │                              │                                                   │   │
│  └──────────────────────────────┼───────────────────────────────────────────────────┘   │
│                                 │                                                       │
│           ┌─────────────────────┴─────────────────────┐                                │
│           │                                           │                                │
│           ▼ (FAIL)                                    ▼ (PASS)                         │
│  ┌─────────────────────────┐             ┌─────────────────────────┐                   │
│  │   STAGE 2: AUTO-FIX     │             │  STAGE 3: APPROVAL      │                   │
│  │                         │             │                         │                   │
│  │  • Format fixes         │             │  • Manual approval      │                   │
│  │  • Provider lock update │             │  • Change review        │                   │
│  │  • Syntax corrections   │             │  • Cost verification    │                   │
│  │  • Re-trigger pipeline  │             │                         │                   │
│  │                         │             │                         │                   │
│  │  Max 3 attempts         │             │                         │                   │
│  └─────────────────────────┘             └─────────────────────────┘                   │
│                                                      │                                 │
│                                                      ▼ (APPROVED)                      │
│  ┌─────────────────────────────────────────────────────────────────────────────────┐   │
│  │                      STAGE 4: PRODUCTION DEPLOYMENT                              │   │
│  │                      (ONLY STAGE WITH TERRAFORM APPLY)                           │   │
│  │                                                                                  │   │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐        │   │
│  │  │  Artifact    │  │  Re-Init     │  │   APPLY      │  │   Health     │        │   │
│  │  │ Verification │──│  Production  │──│  (LIVE)      │──│   Check      │        │   │
│  │  │              │  │   Backend    │  │              │  │              │        │   │
│  │  └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘        │   │
│  │                                                                                  │   │
│  └──────────────────────────────────────────────────────────────────────────────────┘   │
│                                                                                         │
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

## Environment Separation

### Dev Environment (Validation Only)

| Aspect | Configuration |
|--------|---------------|
| **Purpose** | Validate production readiness WITHOUT deploying |
| **Backend** | `rideflow-terraform-state-dev` (isolated) |
| **State Key** | `dev/terraform.tfstate` |
| **Apply Allowed** | ❌ NEVER |
| **Commands** | `init`, `validate`, `fmt`, `plan`, `providers lock` |
| **Flags** | `-backend=false` or `-refresh=false`, `-lock=false` |

### Production Environment (Live Deployment)

| Aspect | Configuration |
|--------|---------------|
| **Purpose** | Deploy and manage live infrastructure |
| **Backend** | `rideflow-terraform-state-prod` (production) |
| **State Key** | `prod/terraform.tfstate` |
| **Apply Allowed** | ✅ ONLY after Dev validation passes |
| **Commands** | `init`, `plan`, `apply` |
| **Prerequisites** | Dev PASS, Manual approval, Artifact verification |

## Validation Checks (Dev Stage)

### Check Matrix

| # | Check | Tool | Blocks Production | Auto-Fixable |
|---|-------|------|-------------------|--------------|
| 1 | Terraform syntax | `terraform validate` | ✅ Yes | ❌ No |
| 2 | Code formatting | `terraform fmt -check` | ✅ Yes | ✅ Yes |
| 3 | Provider locking | `terraform providers lock` | ✅ Yes | ✅ Yes |
| 4 | Security vulnerabilities | tfsec | ✅ Yes (Critical/High) | ❌ No |
| 5 | Policy compliance | Checkov | ✅ Yes | ❌ No |
| 6 | IaC vulnerabilities | Trivy | ✅ Yes | ❌ No |
| 7 | Secrets detection | Gitleaks | ✅ Yes | ❌ No |
| 8 | Policy-as-code | OPA/Rego | ✅ Yes | ❌ No |
| 9 | Plan generation | `terraform plan` | ✅ Yes | ❌ No |
| 10 | Destructive changes | Plan analysis | ⚠️ Warning | ❌ No |
| 11 | Cost estimation | Infracost | ℹ️ Info only | ❌ No |
| 12 | Deprecated syntax | Terraform | ✅ Yes | ✅ Yes |

### Security Scan Thresholds

```yaml
# Zero tolerance for Critical and High findings
maxSecurityFindings: 0

# These severities BLOCK production:
- CRITICAL
- HIGH

# These generate warnings but don't block:
- MEDIUM
- LOW
```

## Policy-as-Code (OPA) Rules

The pipeline enforces the following policies via OPA/Rego:

### Encryption Policies
- S3 buckets must have server-side encryption
- RDS instances must have storage encryption
- EBS volumes must be encrypted
- ElastiCache must have encryption at rest AND in transit
- DocumentDB must have encryption enabled

### Public Access Policies
- S3 buckets must block all public access
- RDS instances must NOT be publicly accessible
- ElastiCache must use private subnets

### Network Security Policies
- Security groups cannot allow 0.0.0.0/0 ingress (except 80/443)
- VPCs should have flow logs enabled
- NACLs cannot allow all traffic from internet

### IAM Policies
- No IAM policies with `*:*` (admin access)
- IAM roles should have permissions boundaries
- IAM users are forbidden (use roles instead)
- IAM access keys are forbidden (use IRSA)

### Tagging Policies
- All resources must have: `Project`, `Environment`, `ManagedBy`
- Cost allocation tags recommended: `CostCenter`, `Team`

### High Availability Policies
- Production RDS must have Multi-AZ enabled
- Production RDS must have deletion protection
- EKS node groups should have min_size >= 2

## Auto-Fix Agent

When Dev validation fails, the auto-fix agent attempts automatic remediation:

### Fixable Issues
1. ✅ Terraform formatting (`terraform fmt -recursive`)
2. ✅ Provider lock file regeneration
3. ✅ Deprecated interpolation syntax

### Non-Fixable Issues (Manual Intervention Required)
1. ❌ Security vulnerabilities
2. ❌ Policy violations
3. ❌ Complex configuration errors
4. ❌ Missing required resources
5. ❌ Invalid variable values

### Auto-Fix Flow
```
Dev Fails → Auto-Fix Agent Runs → Commit Fixes → Push → Re-trigger Pipeline
                    ↓
            Max 3 attempts
                    ↓
         Manual intervention required
```

## Production Deployment Prerequisites

Before `terraform apply` runs in production:

1. **Dev Validation Verdict**: Must be `PASS`
2. **Security Scans**: Zero Critical/High findings
3. **Policy Compliance**: Zero violations
4. **Secrets Detection**: No secrets found
5. **Manual Approval**: Required (Azure DevOps environment gate)
6. **Artifact Verification**:
   - Plan file exists
   - Provider lock file exists
   - Commit hash matches
7. **Provider Re-verification**: Versions match Dev validation

## Artifact Outputs

### Dev Stage Artifacts
| Artifact | Contents |
|----------|----------|
| `dev-syntax-validation` | `providers.lock.hcl` |
| `dev-security-reports` | `tfsec-report.json`, `checkov-report.json`, `trivy-report.json`, `gitleaks-report.json` |
| `dev-terraform-plan` | `validated-plan.tfplan`, `validated-plan.json`, `plan-output.txt` |
| `dev-cost-estimation` | `cost-report.json`, `cost-summary.txt` |
| `dev-policy-reports` | `opa-results.json` |
| `dev-readiness-verdict` | `readiness-verdict.json` |

### Production Stage Artifacts
| Artifact | Contents |
|----------|----------|
| `production-deployment-results` | `outputs.json`, `resource-inventory.txt` |
| `deployment-report` | `deployment-report.json` |

## Enforcement Rules

### Absolute Rules (Non-Negotiable)
1. **Dev NEVER runs `terraform apply`**
2. **Production is the ONLY `apply` environment**
3. **No shared state between Dev and Production**
4. **Production requires 100% Dev pass**
5. **Manual approval required for Production**

### Pipeline Configuration
```yaml
# Dev Stage - Validation Only
terraform init -backend=false
terraform validate
terraform fmt -check
terraform plan -refresh=false -lock=false

# Production Stage - Live Deployment
terraform init -backend-config="bucket=rideflow-terraform-state-prod"
terraform apply -auto-approve
```

## Troubleshooting

### Dev Validation Fails
1. Check the specific failing job in pipeline logs
2. Review security scan reports
3. Review OPA policy violations
4. Wait for auto-fix attempt (if applicable)
5. Fix issues manually if auto-fix fails

### Production Blocked
1. Verify Dev validation passed (check verdict artifact)
2. Ensure manual approval completed
3. Verify artifact integrity
4. Check commit hash matches

### Auto-Fix Loop
1. Check auto-fix agent logs
2. Review what fixes were applied
3. If max attempts exceeded, manual intervention required

## File Locations

```
rideflow/infrastructure/terraform/
├── policies/
│   └── terraform-security.rego      # OPA policies
├── scripts/
│   └── auto-fix-agent.sh            # Auto-fix script
├── environments/
│   ├── dev/
│   │   └── backend.tfvars           # Dev backend config
│   └── prod/
│       ├── backend.tfvars           # Prod backend config
│       └── terraform.tfvars         # Prod variables
└── docs/
    └── CICD-GATED-PIPELINE.md       # This document

Ride-Hailing-Platform/
└── azure-pipelines-terraform-gated.yml  # Pipeline definition
```

## Success Criteria

The pipeline is considered successful when:

1. ✅ Dev never deploys resources
2. ✅ Dev fully validates production readiness
3. ✅ Production is the only live deployment path
4. ✅ Any Dev failure triggers auto-fix
5. ✅ No unsafe or partial deployments are possible

---

*Document Version: 1.0*
*Last Updated: 2026-01-05*
*Pipeline: azure-pipelines-terraform-gated.yml*
