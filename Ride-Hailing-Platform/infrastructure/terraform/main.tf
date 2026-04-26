# ===========================================
# RideFlow Terraform Main Configuration
# AWS Cloud Infrastructure
# ===========================================

terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.30"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.5"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = "~> 2.24"
    }
    helm = {
      source  = "hashicorp/helm"
      version = "~> 2.12"
    }
  }

  backend "s3" {
    bucket         = "rideflow-terraform-state-992382449461"
    key            = "terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "rideflow-terraform-locks"
    encrypt        = true
  }
}

# ===========================================
# PROVIDERS
# ===========================================
provider "aws" {
  region = "us-east-1"
  default_tags {
    tags = {
      Project     = "RideFlow"
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}

provider "kubernetes" {
  host                   = module.compute.eks_cluster_endpoint
  cluster_ca_certificate = base64decode(module.compute.eks_cluster_ca_certificate)
  token                  = module.compute.eks_token
}

provider "helm" {
  kubernetes {
    host                   = module.compute.eks_cluster_endpoint
    cluster_ca_certificate = base64decode(module.compute.eks_cluster_ca_certificate)
    token                  = module.compute.eks_token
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
    Project     = "RideFlow"
    Environment = var.environment
    ManagedBy   = "Terraform"
    Owner       = var.owner
  }

  resource_prefix = "${var.project_name}-${var.environment}"
  account_id      = data.aws_caller_identity.current.account_id
  region          = data.aws_region.current.name
}

# ===========================================
# MODULES
# ===========================================
module "networking" {
  source = "./modules/networking"

  resource_prefix       = local.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  vpc_cidr              = var.vpc_cidr
  availability_zones    = data.aws_availability_zones.available.names
  public_subnet_cidrs   = var.public_subnet_cidrs
  private_subnet_cidrs  = var.private_subnet_cidrs
  database_subnet_cidrs = var.database_subnet_cidrs
}

module "security" {
  source = "./modules/security"

  resource_prefix = local.resource_prefix
  environment     = var.environment
  tags            = local.common_tags
  vpc_id          = module.networking.vpc_id
}

module "database" {
  source = "./modules/database"

  resource_prefix            = local.resource_prefix
  environment                = var.environment
  tags                       = local.common_tags
  vpc_id                     = module.networking.vpc_id
  database_subnet_ids        = module.networking.database_subnet_ids
  database_security_group_id = module.networking.database_security_group_id
  secrets_manager_arn        = module.security.secrets_manager_arn
  postgres_admin_login       = var.postgres_admin_login
  postgres_instance_class    = var.postgres_instance_class
  postgres_storage_gb        = var.postgres_storage_gb
}

module "cache" {
  source = "./modules/cache"

  resource_prefix             = local.resource_prefix
  environment                 = var.environment
  tags                        = local.common_tags
  vpc_id                      = module.networking.vpc_id
  cache_subnet_ids            = module.networking.private_subnet_ids
  cache_security_group_id     = module.networking.cache_security_group_id
  elasticache_node_type       = var.elasticache_node_type
  elasticache_num_cache_nodes = var.elasticache_num_cache_nodes
  secrets_manager_arn         = module.security.secrets_manager_arn
}

module "compute" {
  source = "./modules/compute"

  resource_prefix         = local.resource_prefix
  environment             = var.environment
  tags                    = local.common_tags
  vpc_id                  = module.networking.vpc_id
  private_subnet_ids      = module.networking.private_subnet_ids
  eks_security_group_id   = module.networking.eks_security_group_id
  ecr_repository_url      = module.registry.ecr_registry_url
  secrets_manager_arn     = module.security.secrets_manager_arn
  kubernetes_version      = var.kubernetes_version
  eks_node_instance_types = var.eks_node_instance_types
  eks_desired_capacity    = var.eks_desired_capacity
  eks_min_size            = var.eks_min_size
  eks_max_size            = var.eks_max_size
}

module "registry" {
  source = "./modules/registry"

  resource_prefix   = local.resource_prefix
  environment       = var.environment
  tags              = local.common_tags
  repository_prefix = "rideflow"
  service_names = [
    # Core Platform Services (22 total)
    "api-gateway",
    "user-service",
    "ride-service",
    "driver-service",
    "payment-service",
    "notification-service",
    "matching-service",
    "pricing-service",
    "location-service",
    "analytics-service",
    "admin-service",
    "ai-service",
    "gamification-service",
    "support-service",
    "safety-service",
    "surge-service",
    "ratings-service",
    "fleet-service",
    "promo-service",
    "subscription-service",
    "scheduling-service",
    "vehicle-service"
  ]
}

module "monitoring" {
  source = "./modules/monitoring"

  resource_prefix        = local.resource_prefix
  environment            = var.environment
  tags                   = local.common_tags
  eks_cluster_name       = module.compute.eks_cluster_name
  log_retention_days     = var.log_retention_days
  alert_email_recipients = var.alert_email_recipients
}

module "messaging" {
  source = "./modules/messaging"

  resource_prefix     = local.resource_prefix
  environment         = var.environment
  tags                = local.common_tags
  secrets_manager_arn = module.security.secrets_manager_arn
}

module "cdn" {
  source = "./modules/cdn"

  resource_prefix = local.resource_prefix
  environment     = var.environment
  tags            = local.common_tags
  custom_domains  = var.custom_domains
}

# ===========================================
# CI/CD MODULE (CodePipeline & CodeBuild)
# ===========================================
module "cicd" {
  source = "./modules/cicd"
  count  = var.enable_cicd ? 1 : 0

  resource_prefix    = local.resource_prefix
  environment        = var.environment
  tags               = local.common_tags

  # GitHub Configuration
  github_repo   = var.github_repo
  github_branch = var.github_branch

  # ECR Repositories (per-service)
  ecr_repository_urls = module.registry.ecr_repository_urls

  # EKS Configuration
  eks_cluster_name  = module.compute.eks_cluster_name
  staging_namespace = var.staging_namespace
  prod_namespace    = var.prod_namespace

  # Network Configuration
  vpc_id             = module.networking.vpc_id
  private_subnet_ids = module.networking.private_subnet_ids

  # Build Configuration
  build_compute_type = var.cicd_build_compute_type
  log_retention_days = var.log_retention_days

  # Notifications
  notification_emails = var.alert_email_recipients
  approval_emails     = var.cicd_approval_emails

  depends_on = [module.compute, module.registry, module.networking]
}
