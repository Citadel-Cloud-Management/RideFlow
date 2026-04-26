# ECS Fargate Migration - Discovery Report

**Generated:** 2026-01-08
**Phase:** 1 - Discovery & Inventory
**Status:** Complete

---

## Executive Summary

This report documents the complete infrastructure discovery for the RideFlow platform migration from EKS/Kubernetes to AWS ECS Fargate. The analysis covers all infrastructure code, Kubernetes manifests, CI/CD pipelines, and containerized services.

---

## Current Infrastructure Inventory

### Kubernetes Infrastructure

| Category | Count | Location |
|----------|-------|----------|
| K8s YAML Manifests | 87 | `infrastructure/kubernetes/` |
| Services | 17 | `infrastructure/kubernetes/base/` |
| Terraform Files | 419 | Multiple locations |
| Dockerfiles | 64 | Service directories |
| GitHub Workflows | 8 | `.github/workflows/` |

### Services Inventory (17 Services)

| Service | Port | Resource Requests | Resource Limits |
|---------|------|-------------------|-----------------|
| admin-service | 3001 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| ai-service | 3015 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| analytics-service | 3010 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| driver-finance-service | 3008 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| driver-service | 3003 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| loyalty-service | 3012 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| maps-service | 3009 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| matching-service | 3006 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| negotiation-service | 3007 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| notification-service | 3004 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| payment-service | 3005 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| pooling-service | 3013 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| pricing-service | 3011 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| safety-service | 3017 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| subscription-service | 3014 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| sustainability-service | 3016 | 100m CPU / 256Mi | 500m CPU / 512Mi |
| user-service | 3002 | 100m CPU / 256Mi | 500m CPU / 512Mi |

---

## Terraform Infrastructure Analysis

### Current Terraform Modules

| Module | Location | Purpose | Action Required |
|--------|----------|---------|-----------------|
| eks_cluster | `marketing-platform/infrastructure/terraform/modules/eks_cluster/` | EKS cluster provisioning | **DELETE** |
| networking | `marketing-platform/infrastructure/terraform/modules/networking/` | VPC, subnets | REUSE |
| ecr_registry | `marketing-platform/infrastructure/terraform/modules/ecr_registry/` | Container registry | REUSE |
| cognito_auth | `marketing-platform/infrastructure/terraform/modules/cognito_auth/` | Authentication | REUSE |
| elasticache | `marketing-platform/infrastructure/terraform/modules/elasticache/` | Redis cache | REUSE |
| cloudwatch_monitoring | `marketing-platform/infrastructure/terraform/modules/cloudwatch_monitoring/` | Monitoring | UPDATE |
| api_gateway | `marketing-platform/infrastructure/terraform/modules/api_gateway/` | API Gateway | REVIEW |
| cloudfront_cdn | `marketing-platform/infrastructure/terraform/modules/cloudfront_cdn/` | CDN | REUSE |
| acm_certificates | `marketing-platform/infrastructure/terraform/modules/acm_certificates/` | SSL certs | REUSE |

### EKS Resources to Delete

```hcl
# MUST DELETE - EKS Cluster Module Resources
aws_eks_cluster.main
aws_eks_node_group.main
aws_iam_role.cluster
aws_iam_role.node
aws_security_group.cluster
aws_security_group.node
aws_eks_addon.vpc_cni
aws_eks_addon.kube_proxy
aws_eks_addon.coredns
aws_eks_addon.ebs_csi_driver
aws_iam_openid_connect_provider.cluster
```

---

## Kubernetes Manifest Analysis

### Current K8s Resource Types

| Resource Type | Count | ECS Equivalent |
|---------------|-------|----------------|
| Deployment | 17 | ECS Task Definition + Service |
| Service | 17 | ALB Target Group |
| HPA | 17 | App Auto Scaling |
| PDB | 17 | ECS Service minimumHealthyPercent |
| ConfigMap | 1+ | SSM Parameter Store |
| Secret | 1+ | AWS Secrets Manager |
| ServiceAccount | 17 | ECS Task IAM Role |
| NetworkPolicy | 1 | Security Groups |

### K8s-Specific Features to Migrate

| K8s Feature | Current Usage | ECS Replacement |
|-------------|---------------|-----------------|
| livenessProbe | httpGet /health | ECS Health Check |
| readinessProbe | httpGet /health | ALB Target Group Health |
| configMapRef | rideflow-common-config | SSM Parameter Store |
| secretRef | database-secrets | AWS Secrets Manager |
| serviceAccount | per-service-sa | ECS Task IAM Role |
| podAntiAffinity | hostname spread | Fargate automatic spread |
| emptyDir volumes | /tmp | Fargate ephemeral storage |

---

## CI/CD Pipeline Analysis

### Current GitHub Workflows

| Workflow | Purpose | Changes Required |
|----------|---------|------------------|
| infrastructure.yml | Terraform + K8s validation | Remove kubectl/kustomize |
| unified-build-push.yml | Docker build & ECR push | KEEP - Already ECS-ready |
| unified-deployment.yml | Service deployment | Replace with ECS deploy |
| e2e-tests.yml | End-to-end testing | Update service URLs |
| load-test.yml | Performance testing | Update endpoints |
| security-scan.yml | Security scanning | KEEP |
| release.yml | Release management | Update for ECS |
| mobile-build.yml | Mobile app builds | NO CHANGES |

### Pipeline Tools to Remove

```yaml
# DELETE FROM ALL PIPELINES
- kubectl apply
- kustomize build
- kubeval
- kubesec
- aws eks update-kubeconfig
```

### Pipeline Tools to Add

```yaml
# ADD TO DEPLOYMENT PIPELINES
- aws ecs update-service
- aws ecs describe-services
- aws ecs wait services-stable
```

---

## Container Registry

### Current ECR Repositories

Registry: `992382449461.dkr.ecr.us-east-1.amazonaws.com`

All 17 RideFlow services have ECR repositories with images tagged:
- `v1.5.1` (latest release)
- `latest`

**Status:** ECR is ready for ECS Fargate - no changes needed.

---

## Security Analysis

### Current IAM Structure

| Role Type | Current | ECS Equivalent |
|-----------|---------|----------------|
| EKS Cluster Role | AmazonEKSClusterPolicy | N/A (delete) |
| EKS Node Role | AmazonEKSWorkerNodePolicy | N/A (delete) |
| IRSA Roles | Per-service SA | ECS Task Role |
| CI/CD Role | ECR push + EKS access | ECR push + ECS deploy |

### Secrets Management

| Secret Type | Current Location | Target Location |
|-------------|------------------|-----------------|
| Database credentials | K8s Secret | AWS Secrets Manager |
| API keys | K8s Secret | AWS Secrets Manager |
| Service configs | K8s ConfigMap | SSM Parameter Store |
| TLS certificates | K8s Secret | ACM |

---

## Cost Comparison Estimate

### Current EKS Costs (Estimated Monthly)

| Resource | Configuration | Est. Cost |
|----------|---------------|-----------|
| EKS Cluster | 1 cluster | $73 |
| EC2 Node Group | 3x t3.medium | $90 |
| NAT Gateway | 1 | $32 |
| Load Balancer | 1 ALB | $16 |
| **Total** | | **~$211/month** |

### Target ECS Fargate Costs (Estimated Monthly)

| Resource | Configuration | Est. Cost |
|----------|---------------|-----------|
| ECS Cluster | 1 cluster | $0 |
| Fargate Tasks | 17 services @ 0.25 vCPU/0.5GB | $85 |
| Fargate Spot | 50% spot usage | -$30 |
| NAT Gateway | 1 | $32 |
| Load Balancer | 1 ALB | $16 |
| **Total** | | **~$103/month** |

**Estimated Savings: ~51% reduction**

---

## Migration Risk Assessment

### Low Risk
- ECR repositories (already in use)
- Networking (VPC reusable)
- ACM certificates (reusable)
- CloudFront CDN (reusable)

### Medium Risk
- Service-to-service communication (DNS changes)
- Health check configurations
- Auto-scaling policies

### High Risk
- Secrets migration (coordinate with dev team)
- CI/CD pipeline updates (test thoroughly)
- DNS cutover (minimize downtime)

---

## Recommended Migration Order

### Phase 1: Foundation (Week 1)
1. Create ECS cluster with Fargate capacity providers
2. Create ALB with listener rules
3. Migrate IAM roles to ECS task roles
4. Set up Secrets Manager and SSM Parameter Store

### Phase 2: Non-Critical Services (Week 2)
5. admin-service
6. analytics-service
7. sustainability-service
8. loyalty-service

### Phase 3: Supporting Services (Week 3)
9. maps-service
10. notification-service
11. pricing-service
12. pooling-service

### Phase 4: Core Services (Week 4)
13. user-service
14. driver-service
15. payment-service
16. matching-service

### Phase 5: Critical Services (Week 5)
17. safety-service
18. negotiation-service
19. ai-service
20. driver-finance-service
21. subscription-service

### Phase 6: Cleanup
22. Delete EKS cluster
23. Remove K8s manifests
24. Update documentation

---

## Next Steps

1. **Proceed to Phase 2:** Architecture Design
   - Design ECS cluster topology
   - Define ALB routing strategy
   - Create networking architecture
   - Design auto-scaling policies

2. **Create Terraform Modules:**
   - `modules/ecs-cluster/`
   - `modules/ecs-service/`
   - `modules/alb/`
   - `modules/iam/`

3. **Update CI/CD Pipelines:**
   - Remove kubectl/kustomize
   - Add ECS deployment steps
   - Update rollback procedures

---

## Appendix A: File Locations

```
infrastructure/
├── kubernetes/
│   ├── base/                    # K8s manifests (DELETE)
│   └── overlays/                # Environment overrides (DELETE)
├── terraform/
│   └── backend.tf               # State backend (UPDATE)
└── monitoring/                  # Monitoring configs (UPDATE)

marketing-platform/infrastructure/terraform/
├── main.tf                      # Main config (UPDATE)
└── modules/
    ├── eks_cluster/             # EKS module (DELETE)
    ├── networking/              # VPC (KEEP)
    ├── ecr_registry/            # ECR (KEEP)
    └── ...                      # Other modules (REVIEW)

.github/workflows/
├── infrastructure.yml           # Infra pipeline (UPDATE)
├── unified-deployment.yml       # Deploy pipeline (REPLACE)
└── ...                          # Other workflows (REVIEW)
```

---

**Report Generated by:** Platform Architect Agent
**Migration Target:** AWS ECS Fargate with Terraform
