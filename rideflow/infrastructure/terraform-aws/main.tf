# ===========================================
# RideFlow AWS Infrastructure
# Main Configuration
# ===========================================

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.24"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.12"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.5"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.0"
    }
  }

  backend "s3" {
    # S3 naming convention: rideflow-<purpose>-<account-id>
    bucket         = "rideflow-terraform-state-992382449461"
    key            = "env/${var.environment}/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "rideflow-terraform-locks"
    encrypt        = true
  }
}

# ===========================================
# PROVIDERS
# ===========================================

provider "aws" {
  region = var.aws_region

  assume_role {
    role_arn     = var.assume_role_arn
    session_name = "TerraformSession"
    external_id  = var.external_id
  }

  default_tags {
    tags = local.common_tags
  }
}

provider "aws" {
  alias  = "us_west_2"
  region = "us-west-2"

  assume_role {
    role_arn     = var.assume_role_arn
    session_name = "TerraformSession"
    external_id  = var.external_id
  }

  default_tags {
    tags = local.common_tags
  }
}

provider "kubernetes" {
  host                   = module.eks.cluster_endpoint
  cluster_ca_certificate = base64decode(module.eks.cluster_ca_certificate)

  exec {
    api_version = "client.authentication.k8s.io/v1beta1"
    command     = "aws"
    args        = ["eks", "get-token", "--cluster-name", module.eks.cluster_name]
  }
}

provider "helm" {
  kubernetes {
    host                   = module.eks.cluster_endpoint
    cluster_ca_certificate = base64decode(module.eks.cluster_ca_certificate)

    exec {
      api_version = "client.authentication.k8s.io/v1beta1"
      command     = "aws"
      args        = ["eks", "get-token", "--cluster-name", module.eks.cluster_name]
    }
  }
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_caller_identity" "current" {}

data "aws_region" "current" {}

data "aws_availability_zones" "available" {
  state = "available"
}

# ===========================================
# LOCAL VALUES
# ===========================================

locals {
  common_tags = {
    Project        = "RideFlow"
    Environment    = var.environment
    ManagedBy      = "terraform"
    Owner          = var.owner
    CostCenter     = var.cost_center
    Application    = "rideflow"
    AutoShutdown   = var.auto_shutdown
    ExpirationDate = var.expiration_date
  }

  resource_prefix = "rideflow-${var.environment}"
  account_id      = data.aws_caller_identity.current.account_id
  region          = data.aws_region.current.name

  # Availability zones (use first 3)
  azs = slice(data.aws_availability_zones.available.names, 0, 3)
}

# ===========================================
# NETWORKING MODULE
# ===========================================

module "networking" {
  source = "./modules/networking"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  vpc_cidr             = var.vpc_cidr
  public_subnet_cidrs  = var.public_subnet_cidrs
  private_subnet_cidrs = var.private_subnet_cidrs
  availability_zones   = local.azs

  # Cost optimization: single NAT for non-prod
  enable_nat_gateway     = true
  single_nat_gateway     = var.environment != "prod"
  enable_vpn_gateway     = false
  enable_dns_hostnames   = true
  enable_dns_support     = true

  # VPC Endpoints for cost optimization (reduce NAT traffic)
  enable_s3_endpoint        = true
  enable_dynamodb_endpoint  = true
  enable_ecr_endpoints      = true
  enable_logs_endpoint      = true
  enable_secretsmanager_endpoint = true
}

# ===========================================
# SECURITY MODULE
# ===========================================

module "security" {
  source = "./modules/security"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  vpc_id = module.networking.vpc_id

  # KMS for encryption
  enable_rds_encryption_key = true
  enable_eks_encryption_key = true
  enable_s3_encryption_key  = true

  # Secrets Manager
  db_credentials = {
    username = var.db_username
    password = var.db_password
  }
}

# ===========================================
# EKS MODULE
# ===========================================

module "eks" {
  source = "./modules/eks"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  vpc_id          = module.networking.vpc_id
  subnet_ids      = module.networking.private_subnet_ids
  cluster_version = var.eks_cluster_version

  # Node groups with cost optimization
  node_groups = var.eks_node_groups

  # Karpenter for autoscaling
  enable_karpenter = var.enable_karpenter

  # Encryption
  cluster_encryption_key_arn = module.security.eks_encryption_key_arn

  # Add-ons
  enable_cluster_autoscaler = !var.enable_karpenter
  enable_metrics_server     = true
  enable_aws_load_balancer_controller = true
  enable_external_dns       = true
  enable_cert_manager       = true

  depends_on = [module.networking]
}

# ===========================================
# RDS MODULE
# ===========================================

module "rds" {
  source = "./modules/rds"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  vpc_id             = module.networking.vpc_id
  subnet_ids         = module.networking.private_subnet_ids
  security_group_ids = [module.security.rds_security_group_id]

  # Database configuration
  engine_version    = var.rds_engine_version
  instance_class    = var.rds_instance_class
  allocated_storage = var.rds_allocated_storage
  max_allocated_storage = var.rds_max_allocated_storage

  # Credentials from Secrets Manager
  db_name  = "rideflow"
  username = var.db_username
  password = var.db_password

  # High availability (prod only)
  multi_az = var.environment == "prod"

  # Encryption
  storage_encrypted = true
  kms_key_id        = module.security.rds_encryption_key_arn

  # Backup
  backup_retention_period = var.environment == "prod" ? 30 : 7
  backup_window          = "03:00-04:00"
  maintenance_window     = "sun:04:00-sun:05:00"

  # Performance insights
  performance_insights_enabled = var.environment == "prod"

  depends_on = [module.networking, module.security]
}

# ===========================================
# ELASTICACHE MODULE
# ===========================================

module "elasticache" {
  source = "./modules/elasticache"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  vpc_id             = module.networking.vpc_id
  subnet_ids         = module.networking.private_subnet_ids
  security_group_ids = [module.security.elasticache_security_group_id]

  # Redis configuration
  node_type            = var.redis_node_type
  num_cache_nodes      = var.redis_num_nodes
  parameter_group_family = "redis7"
  engine_version       = "7.0"

  # Clustering (prod only)
  cluster_mode_enabled = var.environment == "prod"

  # Encryption
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = var.redis_auth_token

  # Automatic failover (prod only)
  automatic_failover_enabled = var.environment == "prod"

  depends_on = [module.networking, module.security]
}

# ===========================================
# ECR MODULE
# ===========================================

module "ecr" {
  source = "./modules/ecr"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  repositories = [
    "api-gateway",
    "auth-service",
    "user-service",
    "driver-service",
    "ride-service",
    "payment-service",
    "notification-service",
    "pricing-service",
    "matching-service",
    "loyalty-service",
    "safety-service",
    "subscription-service",
    "negotiation-service",
    "admin-service",
    "ai-service",
    "web-app"
  ]

  # Image scanning
  scan_on_push = true

  # Lifecycle policy for cost optimization
  image_tag_mutability = "MUTABLE"
  max_image_count      = var.environment == "prod" ? 50 : 10

  # Encryption
  encryption_type = "KMS"
  kms_key_arn     = module.security.ecr_encryption_key_arn
}

# ===========================================
# MESSAGING MODULE (SQS/SNS - replaces Azure Service Bus)
# ===========================================

module "messaging" {
  source = "./modules/messaging"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  # SQS Queues
  queues = [
    "ride-requests",
    "ride-updates",
    "payment-events",
    "notification-events",
    "driver-location-updates",
    "matching-events",
    "pricing-updates"
  ]

  # SNS Topics
  topics = [
    "ride-notifications",
    "payment-notifications",
    "driver-notifications",
    "system-alerts"
  ]

  # DLQ configuration
  enable_dlq              = true
  max_receive_count       = 3
  message_retention_seconds = var.environment == "prod" ? 1209600 : 345600

  # Encryption
  kms_key_id = module.security.sqs_encryption_key_arn
}

# ===========================================
# MONITORING MODULE
# ===========================================

module "monitoring" {
  source = "./modules/monitoring"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  # CloudWatch Log Groups
  # EKS cluster follows naming: rideflow-eks-<environment>
  log_groups = [
    "/aws/eks/rideflow-eks-${var.environment}/cluster",
    "/aws/rds/rideflow-${var.environment}-postgres",
    "/aws/elasticache/rideflow-${var.environment}",
    "/rideflow/${var.environment}/application"
  ]

  # Log retention (cost optimization)
  log_retention_days = var.environment == "prod" ? 90 : 14

  # CloudWatch Alarms
  alarm_email_endpoints = var.alarm_email_endpoints

  # X-Ray tracing
  enable_xray = true

  # Container Insights
  enable_container_insights = true
}

# ===========================================
# COST MANAGEMENT MODULE
# ===========================================

module "cost_management" {
  source = "./modules/cost-management"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  # Budget configuration
  monthly_budget_amount = var.monthly_budget_amount
  budget_alert_threshold = 80

  # Cost anomaly detection
  enable_anomaly_detection = true
  anomaly_threshold_amount = 100

  # Notification endpoints
  budget_notification_emails = var.budget_notification_emails
  finops_notification_email  = var.finops_notification_email
}

# ===========================================
# CDN MODULE (CloudFront)
# ===========================================

module "cdn" {
  source = "./modules/cdn"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  # Origin configuration
  origin_domain_name = module.eks.alb_dns_name

  # SSL Certificate
  acm_certificate_arn = var.acm_certificate_arn

  # Custom domains
  aliases = var.cdn_aliases

  # Price class (cost optimization)
  price_class = var.environment == "prod" ? "PriceClass_All" : "PriceClass_100"

  # WAF (prod only)
  enable_waf = var.environment == "prod"

  depends_on = [module.eks]
}

# ===========================================
# COGNITO MODULE (replaces Azure AD B2C)
# ===========================================

module "cognito" {
  source = "./modules/cognito"

  environment     = var.environment
  resource_prefix = local.resource_prefix
  tags            = local.common_tags

  # User pool configuration
  user_pool_name = "${local.resource_prefix}-users"

  # Password policy
  password_minimum_length    = 12
  password_require_lowercase = true
  password_require_uppercase = true
  password_require_numbers   = true
  password_require_symbols   = true

  # MFA configuration
  mfa_configuration = var.environment == "prod" ? "ON" : "OPTIONAL"

  # Social identity providers
  enable_google_idp   = true
  enable_facebook_idp = true
  enable_apple_idp    = true

  google_client_id     = var.google_oauth_client_id
  google_client_secret = var.google_oauth_client_secret

  # App clients
  app_clients = [
    {
      name         = "web-app"
      callback_urls = var.cognito_callback_urls
      logout_urls   = var.cognito_logout_urls
    },
    {
      name         = "mobile-app"
      callback_urls = var.cognito_mobile_callback_urls
      logout_urls   = var.cognito_mobile_logout_urls
    }
  ]

  # Custom domain
  custom_domain = var.cognito_custom_domain
}
