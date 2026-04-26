# ===========================================
# RideFlow Development Cost Optimization
# Maximum cost savings for development environment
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

  # Aggressive log retention for dev
  log_retention_days   = 7

  # Quick S3 lifecycle transitions
  s3_transition_glacier_days = 30
  s3_expiration_days         = 90

  # Lower budget for dev
  monthly_budget_amount = 500
  budget_alert_emails   = var.budget_alert_emails

  service_names = [
    "api-gateway",
    "auth-service",
    "user-service",
    "driver-service",
    "ride-service",
    "payment-service"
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

  ai_container_image_uri     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/ai-service:dev"
  demand_model_image_uri     = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/demand-model:dev"
  fraud_model_image_uri      = "${data.aws_caller_identity.current.account_id}.dkr.ecr.${var.aws_region}.amazonaws.com/rideflow/fraud-model:dev"

  # Smaller memory for dev (cost savings)
  lambda_memory_size              = 1024
  enable_provisioned_concurrency  = false  # Accept cold starts in dev
  provisioned_concurrency         = 0

  database_secret_arn    = module.database.database_secret_arn
  redis_endpoint         = ""  # No Redis in dev for cost savings

  allowed_origins        = ["*"]
}

# ===========================================
# Development-Specific Settings
# ===========================================

# Database: Aurora Serverless v2 with auto-pause
# - Minimum capacity: 0.5 ACU
# - Maximum capacity: 2 ACU
# - Auto-pause after 5 minutes of inactivity
# - Pause during off-hours (10 PM - 6 AM)

# EKS Settings:
# - Use 100% spot instances
# - Aggressive scale-down (2 minutes idle)
# - Single-AZ for cost savings
# - Smaller instance types (t3.medium, t3a.medium)

# ECR Lifecycle:
# - Keep only last 3 dev images
# - Delete untagged images after 1 day

# CloudWatch:
# - 3-day log retention
# - No detailed metrics (use standard metrics only)
