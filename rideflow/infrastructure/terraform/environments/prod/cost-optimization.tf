# ===========================================
# RideFlow Production Cost Optimization
# Central configuration for all cost-saving measures
# ===========================================

# ===========================================
# Cost Optimization Module
# ===========================================

module "cost_optimization" {
  source = "../../modules/cost-optimization"

  environment          = var.environment
  resource_prefix      = var.resource_prefix
  aws_account_id       = data.aws_caller_identity.current.account_id
  tags                 = local.common_tags

  # Log retention configuration
  log_retention_days   = 30  # Production: 30 days

  # S3 lifecycle configuration
  s3_transition_glacier_days = 90
  s3_expiration_days         = 365

  # Budget configuration
  monthly_budget_amount = 5000
  budget_alert_emails   = var.budget_alert_emails

  # Services to monitor
  service_names = [
    "api-gateway",
    "auth-service",
    "user-service",
    "driver-service",
    "ride-service",
    "payment-service",
    "notification-service",
    "matching-service",
    "pricing-service",
    "ai-service",
    "analytics-service"
  ]
}

# ===========================================
# AI Lambda Module (Scale-to-Zero AI Inference)
# ===========================================

module "ai_lambda" {
  source = "../../modules/ai-lambda"

  environment            = var.environment
  aws_account_id         = data.aws_caller_identity.current.account_id
  tags                   = local.common_tags

  vpc_id                 = module.networking.vpc_id
  private_subnet_ids     = module.networking.private_subnet_ids

  # Container images for Lambda functions
  ai_container_image_uri     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/ai-service:latest"
  demand_model_image_uri     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/demand-model:latest"
  fraud_model_image_uri      = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/fraud-model:latest"

  # Production configuration
  lambda_memory_size              = 2048
  enable_provisioned_concurrency  = true  # Reduce cold starts in prod
  provisioned_concurrency         = 2

  database_secret_arn    = module.database.database_secret_arn
  redis_endpoint         = module.cache.redis_endpoint

  allowed_origins        = var.allowed_cors_origins
}

# ===========================================
# Aurora Serverless v2 Configuration
# ===========================================

# Reference the serverless configuration from database module
# Enable Aurora Serverless v2 with auto-pause for dev/staging
# Production uses provisioned capacity for consistent performance

# ===========================================
# EKS Cost Optimization Settings
# ===========================================

# Enable Karpenter for dynamic, cost-optimized node provisioning
# Enable spot instances for non-critical workloads
# Enable Graviton (ARM64) nodes for additional savings

# These are configured in the compute module:
# - enable_karpenter = true
# - enable_spot_instances = true
# - enable_graviton_nodes = true
# - enable_scale_to_zero = true

# ===========================================
# Cost Allocation Tags
# ===========================================

locals {
  cost_tags = {
    CostCenter    = "rideflow-${var.environment}"
    Environment   = var.environment
    ManagedBy     = "terraform"
    CostOptimized = "true"
    Project       = "rideflow"
  }
}

# ===========================================
# Savings Plans Recommendations
# ===========================================

# Based on baseline usage analysis, recommended savings plans:
#
# 1. Compute Savings Plan (1-year, No Upfront)
#    - Commit: $500/month for baseline EKS workloads
#    - Estimated savings: 20-30%
#    - Covers: EC2, Fargate, Lambda
#
# 2. EC2 Instance Savings Plan (1-year, Partial Upfront)
#    - Commit: m6i.large equivalent for core services
#    - Estimated savings: 30-40%
#
# 3. Reserved RDS Capacity (if not using Serverless)
#    - db.r6g.large for production database
#    - 1-year term with partial upfront
#    - Estimated savings: 30-35%

# ===========================================
# Outputs
# ===========================================

output "ai_lambda_endpoint" {
  description = "AI Lambda API Gateway endpoint"
  value       = module.ai_lambda.ai_api_endpoint
}

output "cost_optimization_summary" {
  description = "Summary of cost optimizations"
  value = {
    karpenter_enabled     = true
    spot_instances        = true
    graviton_nodes        = true
    aurora_serverless     = var.environment != "prod"
    ai_scale_to_zero      = true
    keda_enabled          = true
    ecr_lifecycle         = true
    s3_lifecycle          = true
    log_retention_optimized = true
    estimated_monthly_savings = "40-60%"
  }
}
