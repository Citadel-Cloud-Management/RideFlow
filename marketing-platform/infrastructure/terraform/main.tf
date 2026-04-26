# ═══════════════════════════════════════════════════════════════════════════════════════════════
# GLOBAL SAAS MARKETING PLATFORM - MAIN TERRAFORM CONFIGURATION
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# Self-Advertising Platform running entirely on AWS EKS
# NO EXTERNAL INTEGRATIONS - AWS-Native Only
# ═══════════════════════════════════════════════════════════════════════════════════════════════

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.30"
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
      version = "~> 3.6"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.0"
    }
  }

  backend "s3" {
    # Configured via backend.tfvars
  }
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# PROVIDER CONFIGURATION
# ─────────────────────────────────────────────────────────────────────────────────────────────

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = local.common_tags
  }
}

provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"

  default_tags {
    tags = local.common_tags
  }
}

provider "kubernetes" {
  host                   = module.eks_cluster.cluster_endpoint
  cluster_ca_certificate = base64decode(module.eks_cluster.cluster_certificate_authority_data)

  exec {
    api_version = "client.authentication.k8s.io/v1beta1"
    command     = "aws"
    args        = ["eks", "get-token", "--cluster-name", module.eks_cluster.cluster_name]
  }
}

provider "helm" {
  kubernetes {
    host                   = module.eks_cluster.cluster_endpoint
    cluster_ca_certificate = base64decode(module.eks_cluster.cluster_certificate_authority_data)

    exec {
      api_version = "client.authentication.k8s.io/v1beta1"
      command     = "aws"
      args        = ["eks", "get-token", "--cluster-name", module.eks_cluster.cluster_name]
    }
  }
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# LOCAL VALUES
# ─────────────────────────────────────────────────────────────────────────────────────────────

locals {
  name_prefix = "${var.project_name}-${var.environment}"

  common_tags = {
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "terraform"
    Platform    = "marketing-saas"
    CostCenter  = "marketing-platform"
  }

  # API Categories for the Marketing Platform
  api_categories = [
    "seo",
    "content",
    "growth",
    "email",
    "social",
    "analytics",
    "personalization",
    "reputation",
    "localization",
    "commerce",
    "ai-content"
  ]
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# DATA SOURCES
# ─────────────────────────────────────────────────────────────────────────────────────────────

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}
data "aws_availability_zones" "available" {
  state = "available"
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# NETWORKING MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "networking" {
  source = "./modules/networking"

  name_prefix         = local.name_prefix
  vpc_cidr            = var.vpc_cidr
  availability_zones  = slice(data.aws_availability_zones.available.names, 0, 3)
  enable_nat_gateway  = true
  single_nat_gateway  = var.environment != "prod"
  enable_vpn_gateway  = false
  enable_flow_logs    = true
  flow_logs_retention = var.environment == "prod" ? 90 : 30

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# SECURITY BASELINE MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "security_baseline" {
  source = "./modules/security_baseline"

  name_prefix        = local.name_prefix
  vpc_id             = module.networking.vpc_id
  enable_guardduty   = true
  enable_securityhub = true
  enable_config      = true
  enable_cloudtrail  = true

  # KMS for encryption at rest
  kms_key_deletion_window = var.environment == "prod" ? 30 : 7
  enable_key_rotation     = true

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# ECR REGISTRY MODULE (Container Registry)
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "ecr_registry" {
  source = "./modules/ecr_registry"

  repository_prefix = "marketing-platform"
  kms_key_arn       = module.security_baseline.kms_key_arn

  service_names = [
    "seo-service",
    "content-service",
    "growth-service",
    "email-service",
    "social-service",
    "analytics-service",
    "personalization-service",
    "reputation-service",
    "localization-service",
    "commerce-service",
    "ai-content-service"
  ]

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# EKS CLUSTER MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "eks_cluster" {
  source = "./modules/eks_cluster"

  name_prefix             = local.name_prefix
  cluster_version         = var.eks_cluster_version
  vpc_id                  = module.networking.vpc_id
  private_subnet_ids      = module.networking.private_subnet_ids
  public_subnet_ids       = module.networking.public_subnet_ids
  cluster_encryption_key  = module.security_baseline.kms_key_arn

  # Node groups configuration
  node_groups = {
    system = {
      instance_types = ["m6i.large", "m6i.xlarge"]
      min_size       = var.environment == "prod" ? 3 : 1
      max_size       = var.environment == "prod" ? 10 : 5
      desired_size   = var.environment == "prod" ? 3 : 2
      labels = {
        "workload-type" = "system"
      }
    }
    api = {
      instance_types = ["c6i.xlarge", "c6i.2xlarge"]
      min_size       = var.environment == "prod" ? 3 : 1
      max_size       = var.environment == "prod" ? 20 : 10
      desired_size   = var.environment == "prod" ? 5 : 2
      labels = {
        "workload-type" = "api"
      }
    }
    worker = {
      instance_types = ["r6i.large", "r6i.xlarge"]
      min_size       = var.environment == "prod" ? 2 : 1
      max_size       = var.environment == "prod" ? 15 : 5
      desired_size   = var.environment == "prod" ? 3 : 1
      labels = {
        "workload-type" = "worker"
      }
    }
  }

  # Enable IRSA for service accounts
  enable_irsa = true

  # EKS Addons
  enable_cluster_autoscaler    = true
  enable_aws_load_balancer     = true
  enable_external_dns          = true
  enable_metrics_server        = true
  enable_cluster_logging       = true

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# RDS AURORA MODULE (PostgreSQL)
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "rds_aurora" {
  source = "./modules/rds_aurora"

  name_prefix          = local.name_prefix
  vpc_id               = module.networking.vpc_id
  database_subnet_ids  = module.networking.database_subnet_ids
  allowed_cidr_blocks  = [var.vpc_cidr]

  # Aurora Serverless v2 configuration
  engine_version       = "15.4"
  serverless_min_acu   = var.environment == "prod" ? 2 : 0.5
  serverless_max_acu   = var.environment == "prod" ? 64 : 16

  # Database settings
  database_name        = "marketing_platform"
  master_username      = "admin"

  # Encryption and backup
  kms_key_arn          = module.security_baseline.kms_key_arn
  backup_retention     = var.environment == "prod" ? 35 : 7
  deletion_protection  = var.environment == "prod"

  # Performance Insights
  enable_performance_insights = true

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# ELASTICACHE MODULE (Redis)
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "elasticache" {
  source = "./modules/elasticache"

  name_prefix         = local.name_prefix
  vpc_id              = module.networking.vpc_id
  cache_subnet_ids    = module.networking.database_subnet_ids
  allowed_cidr_blocks = [var.vpc_cidr]

  # Redis configuration
  engine_version      = "7.0"
  node_type           = var.environment == "prod" ? "cache.r6g.xlarge" : "cache.t4g.medium"
  num_cache_clusters  = var.environment == "prod" ? 3 : 1

  # Encryption
  at_rest_encryption  = true
  transit_encryption  = true
  kms_key_arn         = module.security_baseline.kms_key_arn

  # Automatic failover for production
  automatic_failover  = var.environment == "prod"

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# OPENSEARCH MODULE (for SEO & Analytics)
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "opensearch" {
  source = "./modules/opensearch"

  name_prefix         = local.name_prefix
  vpc_id              = module.networking.vpc_id
  subnet_ids          = module.networking.database_subnet_ids
  allowed_cidr_blocks = [var.vpc_cidr]

  # OpenSearch configuration
  engine_version      = "OpenSearch_2.11"
  instance_type       = var.environment == "prod" ? "r6g.xlarge.search" : "t3.medium.search"
  instance_count      = var.environment == "prod" ? 3 : 1

  # Storage
  ebs_volume_size     = var.environment == "prod" ? 500 : 100
  ebs_volume_type     = "gp3"

  # Encryption
  encrypt_at_rest     = true
  node_to_node_encryption = true
  kms_key_arn         = module.security_baseline.kms_key_arn

  # Zone awareness for production
  zone_awareness      = var.environment == "prod"

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# S3 STORAGE MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "s3_storage" {
  source = "./modules/s3_storage"

  name_prefix  = local.name_prefix
  kms_key_arn  = module.security_baseline.kms_key_arn

  # Buckets for marketing platform
  buckets = {
    content = {
      versioning          = true
      lifecycle_rules     = true
      intelligent_tiering = true
    }
    assets = {
      versioning          = true
      lifecycle_rules     = true
      intelligent_tiering = true
    }
    analytics = {
      versioning          = false
      lifecycle_rules     = true
      intelligent_tiering = true
    }
    backups = {
      versioning          = true
      lifecycle_rules     = true
      intelligent_tiering = false
    }
    logs = {
      versioning          = false
      lifecycle_rules     = true
      intelligent_tiering = false
    }
  }

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# CLOUDFRONT CDN MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "cloudfront_cdn" {
  source = "./modules/cloudfront_cdn"

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  name_prefix          = local.name_prefix
  content_bucket_arn   = module.s3_storage.bucket_arns["content"]
  content_bucket_domain = module.s3_storage.bucket_domains["content"]
  assets_bucket_arn    = module.s3_storage.bucket_arns["assets"]
  assets_bucket_domain = module.s3_storage.bucket_domains["assets"]

  # API Gateway origin
  api_gateway_domain   = module.api_gateway.api_domain

  # SSL/TLS
  acm_certificate_arn  = module.acm_certificates.cloudfront_certificate_arn

  # WAF
  web_acl_arn          = module.waf_shield.cloudfront_web_acl_arn

  # Price class
  price_class          = var.environment == "prod" ? "PriceClass_All" : "PriceClass_100"

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# API GATEWAY MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "api_gateway" {
  source = "./modules/api_gateway"

  name_prefix     = local.name_prefix
  vpc_id          = module.networking.vpc_id
  vpc_link_subnets = module.networking.private_subnet_ids

  # Integration with EKS
  eks_cluster_endpoint = module.eks_cluster.cluster_endpoint

  # API categories
  api_categories  = local.api_categories

  # Rate limiting
  throttle_rate_limit  = var.environment == "prod" ? 10000 : 1000
  throttle_burst_limit = var.environment == "prod" ? 5000 : 500

  # Logging
  enable_access_logging = true
  log_retention_days    = var.environment == "prod" ? 90 : 30

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# SQS QUEUES MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "sqs_queues" {
  source = "./modules/sqs_queues"

  name_prefix  = local.name_prefix
  kms_key_arn  = module.security_baseline.kms_key_arn

  # Queues for each API category
  queues = {
    seo-crawl = {
      visibility_timeout = 300
      message_retention  = 1209600  # 14 days
      dlq_enabled        = true
    }
    content-processing = {
      visibility_timeout = 600
      message_retention  = 1209600
      dlq_enabled        = true
    }
    email-campaigns = {
      visibility_timeout = 120
      message_retention  = 604800  # 7 days
      dlq_enabled        = true
      fifo              = true
    }
    analytics-events = {
      visibility_timeout = 60
      message_retention  = 86400   # 1 day
      dlq_enabled        = true
    }
    ai-generation = {
      visibility_timeout = 900
      message_retention  = 1209600
      dlq_enabled        = true
    }
  }

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# SNS TOPICS MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "sns_topics" {
  source = "./modules/sns_topics"

  name_prefix  = local.name_prefix
  kms_key_arn  = module.security_baseline.kms_key_arn

  # Topics for event-driven architecture
  topics = [
    "content-published",
    "campaign-completed",
    "seo-report-ready",
    "analytics-aggregated",
    "user-actions",
    "system-alerts"
  ]

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# SES EMAIL MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "ses_email" {
  source = "./modules/ses_email"

  name_prefix         = local.name_prefix
  domain              = var.domain_name
  enable_dkim         = true
  enable_spf          = true
  enable_dmarc        = true

  # Configuration set
  enable_tracking     = true
  enable_reputation_metrics = true

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# COGNITO AUTH MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "cognito_auth" {
  source = "./modules/cognito_auth"

  name_prefix          = local.name_prefix

  # User pool configuration
  password_policy = {
    minimum_length    = 12
    require_lowercase = true
    require_uppercase = true
    require_numbers   = true
    require_symbols   = true
  }

  # MFA
  mfa_configuration    = var.environment == "prod" ? "OPTIONAL" : "OFF"

  # Email configuration
  ses_email_identity   = module.ses_email.email_identity_arn
  from_email           = "noreply@${var.domain_name}"

  # App clients
  app_clients = {
    web = {
      generate_secret = false
      oauth_flows     = ["code"]
    }
    api = {
      generate_secret = true
      oauth_flows     = ["client_credentials"]
    }
  }

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# WAF & SHIELD MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "waf_shield" {
  source = "./modules/waf_shield"

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  name_prefix          = local.name_prefix

  # WAF rules
  enable_rate_limiting = true
  rate_limit           = 2000
  enable_sql_injection = true
  enable_xss           = true
  enable_geo_blocking  = false

  # Shield Advanced (production only)
  enable_shield_advanced = var.environment == "prod"

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# CLOUDWATCH MONITORING MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "cloudwatch_monitoring" {
  source = "./modules/cloudwatch_monitoring"

  name_prefix = local.name_prefix

  # Dashboards
  create_dashboards = true
  dashboard_categories = local.api_categories

  # Alarms
  eks_cluster_name     = module.eks_cluster.cluster_name
  rds_cluster_id       = module.rds_aurora.cluster_id
  elasticache_cluster_id = module.elasticache.cluster_id
  opensearch_domain    = module.opensearch.domain_name

  # SNS for alerts
  alarm_sns_topic_arn  = module.sns_topics.topic_arns["system-alerts"]

  # Log groups retention
  log_retention_days   = var.environment == "prod" ? 90 : 30

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# ROUTE53 DNS MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "route53_dns" {
  source = "./modules/route53_dns"

  domain_name          = var.domain_name
  create_hosted_zone   = var.create_hosted_zone

  # Records
  cloudfront_distribution = module.cloudfront_cdn.distribution_domain
  api_gateway_domain      = module.api_gateway.api_domain

  # Health checks
  enable_health_checks = var.environment == "prod"

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# ACM CERTIFICATES MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "acm_certificates" {
  source = "./modules/acm_certificates"

  providers = {
    aws           = aws
    aws.us_east_1 = aws.us_east_1
  }

  domain_name     = var.domain_name
  route53_zone_id = module.route53_dns.zone_id

  # Subject alternative names
  san = [
    "*.${var.domain_name}",
    "api.${var.domain_name}",
    "cdn.${var.domain_name}"
  ]

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# SECRETS MANAGER MODULE
# ─────────────────────────────────────────────────────────────────────────────────────────────

module "secrets_manager" {
  source = "./modules/secrets_manager"

  name_prefix  = local.name_prefix
  kms_key_arn  = module.security_baseline.kms_key_arn

  # Secrets to create
  secrets = {
    "database-credentials" = {
      description = "Aurora PostgreSQL credentials"
      rotation    = true
    }
    "redis-auth" = {
      description = "ElastiCache Redis authentication"
      rotation    = false
    }
    "api-keys" = {
      description = "Internal API keys"
      rotation    = true
    }
    "jwt-secrets" = {
      description = "JWT signing keys"
      rotation    = true
    }
  }

  # Rotation schedule
  rotation_days = 30

  tags = local.common_tags
}
