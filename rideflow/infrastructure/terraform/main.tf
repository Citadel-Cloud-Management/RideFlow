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
  token                  = data.aws_eks_cluster_auth.main.token
}

provider "helm" {
  kubernetes {
    host                   = module.compute.eks_cluster_endpoint
    cluster_ca_certificate = base64decode(module.compute.eks_cluster_ca_certificate)
    token                  = data.aws_eks_cluster_auth.main.token
  }
}

data "aws_caller_identity" "current" {}
data "aws_availability_zones" "available" { state = "available" }
data "aws_eks_cluster_auth" "main" { name = module.compute.eks_cluster_name }

locals {
  common_tags = {
    Project     = "RideFlow"
    Environment = var.environment
    ManagedBy   = "Terraform"
    Owner       = var.owner
  }
  resource_prefix    = "${var.project_name}-${var.environment}"
  availability_zones = slice(data.aws_availability_zones.available.names, 0, 3)
}

module "networking" {
  source              = "./modules/networking"
  resource_prefix     = local.resource_prefix
  environment         = var.environment
  tags                = local.common_tags
  availability_zones  = local.availability_zones
  vpc_cidr            = var.vpc_cidr
  public_subnet_cidrs   = var.public_subnet_cidrs
  private_subnet_cidrs  = var.private_subnet_cidrs
  database_subnet_cidrs = var.database_subnet_cidrs
}

module "security" {
  source                = "./modules/security"
  resource_prefix       = local.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  eks_oidc_provider_arn = module.compute.eks_oidc_provider_arn
  eks_oidc_provider     = module.compute.eks_oidc_provider
  depends_on            = [module.compute]
}

module "database" {
  source                     = "./modules/database"
  resource_prefix            = local.resource_prefix
  environment                = var.environment
  tags                       = local.common_tags
  vpc_id                     = module.networking.vpc_id
  database_subnet_ids        = module.networking.database_subnet_ids
  database_security_group_id = module.networking.database_security_group_id
  postgres_admin_login       = var.postgres_admin_login
  postgres_instance_class    = var.postgres_instance_class
  postgres_allocated_storage = var.postgres_allocated_storage
  documentdb_instance_class  = var.documentdb_instance_class
  documentdb_instance_count  = var.documentdb_instance_count
  secrets_manager_arn        = module.security.secrets_manager_arn
  depends_on                 = [module.networking, module.security]
}

module "cache" {
  source                      = "./modules/cache"
  resource_prefix             = local.resource_prefix
  environment                 = var.environment
  tags                        = local.common_tags
  vpc_id                      = module.networking.vpc_id
  cache_subnet_ids            = module.networking.database_subnet_ids
  cache_security_group_id     = module.networking.cache_security_group_id
  elasticache_node_type       = var.elasticache_node_type
  elasticache_num_cache_nodes = var.elasticache_num_cache_nodes
  secrets_manager_arn         = module.security.secrets_manager_arn
  depends_on                  = [module.networking, module.security]
}

module "registry" {
  source          = "./modules/registry"
  resource_prefix = local.resource_prefix
  environment     = var.environment
  tags            = local.common_tags
}

module "monitoring" {
  source           = "./modules/monitoring"
  resource_prefix  = local.resource_prefix
  environment      = var.environment
  tags             = local.common_tags
  aws_region       = var.aws_region
  eks_cluster_name = module.compute.eks_cluster_name
  rds_instance_id  = module.database.rds_instance_id
  elasticache_id   = module.cache.elasticache_id
  depends_on       = [module.compute, module.database, module.cache]
}

module "compute" {
  source                  = "./modules/compute"
  resource_prefix         = local.resource_prefix
  environment             = var.environment
  tags                    = local.common_tags
  vpc_id                  = module.networking.vpc_id
  private_subnet_ids      = module.networking.private_subnet_ids
  eks_security_group_id   = module.networking.eks_security_group_id
  eks_cluster_version     = var.eks_cluster_version
  eks_node_instance_types = var.eks_node_instance_types
  eks_desired_capacity    = var.eks_desired_capacity
  eks_min_size            = var.eks_min_size
  eks_max_size            = var.eks_max_size
  enable_spot_instances   = var.enable_spot_instances
  depends_on              = [module.networking]
}

module "messaging" {
  source          = "./modules/messaging"
  resource_prefix = local.resource_prefix
  environment     = var.environment
  tags            = local.common_tags
  kms_key_arn     = module.security.kms_key_arn
  depends_on      = [module.security]
}

module "cdn" {
  source          = "./modules/cdn"
  resource_prefix = local.resource_prefix
  environment     = var.environment
  tags            = local.common_tags
  alb_dns_name    = module.loadbalancer.alb_dns_name
  waf_web_acl_arn = module.security.waf_web_acl_arn
  depends_on      = [module.security, module.loadbalancer]
}

module "websocket" {
  source             = "./modules/websocket"
  resource_prefix    = local.resource_prefix
  environment        = var.environment
  tags               = local.common_tags
  log_retention_days = var.log_retention_days
}

module "loadbalancer" {
  source            = "./modules/loadbalancer"
  resource_prefix   = local.resource_prefix
  environment       = var.environment
  tags              = local.common_tags
  vpc_id            = module.networking.vpc_id
  public_subnet_ids = module.networking.public_subnet_ids
  waf_web_acl_arn   = module.security.waf_web_acl_arn
  certificate_arn   = var.certificate_arn
  depends_on        = [module.networking, module.security]
}

module "backup" {
  source                = "./modules/backup"
  count                 = var.enable_backup ? 1 : 0
  resource_prefix       = local.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  backup_retention_days = var.backup_retention_days
  rds_arn               = module.database.rds_instance_id
  documentdb_arn        = module.database.documentdb_cluster_id
  depends_on            = [module.database]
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

  # ECR Repositories
  ecr_repository_urls = {
    api_gateway       = module.registry.ecr_repository_url
    user_service      = module.registry.ecr_repository_url
    ride_service      = module.registry.ecr_repository_url
    driver_service    = module.registry.ecr_repository_url
    payment_service   = module.registry.ecr_repository_url
    notification_service = module.registry.ecr_repository_url
  }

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
