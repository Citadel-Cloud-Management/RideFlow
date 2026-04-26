# ===========================================
# RideFlow Staging Cost Optimization
# Balanced cost savings with production-like testing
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

  # Moderate log retention for staging
  log_retention_days   = 14

  # Moderate S3 lifecycle
  s3_transition_glacier_days = 60
  s3_expiration_days         = 180

  # Staging budget
  monthly_budget_amount = 1500
  budget_alert_emails   = var.budget_alert_emails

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
# AI Lambda Module (Scale-to-Zero)
# ===========================================

module "ai_lambda" {
  source = "../../modules/ai-lambda"

  environment            = var.environment
  aws_account_id         = data.aws_caller_identity.current.account_id
  tags                   = local.common_tags

  vpc_id                 = module.networking.vpc_id
  private_subnet_ids     = module.networking.private_subnet_ids

  ai_container_image_uri     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/ai-service:staging"
  demand_model_image_uri     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/demand-model:staging"
  fraud_model_image_uri      = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/fraud-model:staging"

  # Moderate memory for staging
  lambda_memory_size              = 1536
  enable_provisioned_concurrency  = false  # Accept some cold starts
  provisioned_concurrency         = 0

  database_secret_arn    = module.database.database_secret_arn
  redis_endpoint         = module.cache.redis_endpoint

  allowed_origins        = var.allowed_cors_origins
}

# ===========================================
# Staging-Specific Settings
# ===========================================

# Database: Aurora Serverless v2 with auto-pause
# - Minimum capacity: 0.5 ACU
# - Maximum capacity: 4 ACU
# - Auto-pause after 15 minutes of inactivity
# - Pause during off-hours (11 PM - 7 AM)

# EKS Settings:
# - Mix of on-demand (30%) and spot (70%) instances
# - Scale-down after 5 minutes idle
# - Multi-AZ for testing availability
# - Mix of instance types

# ECR Lifecycle:
# - Keep last 5 staging images
# - Delete untagged images after 1 day

# CloudWatch:
# - 7-day log retention
# - Standard metrics with some detailed metrics for testing
