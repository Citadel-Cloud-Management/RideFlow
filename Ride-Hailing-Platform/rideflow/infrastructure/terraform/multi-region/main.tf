# ===========================================
# RideFlow Multi-Region Terraform Configuration
# AWS Multi-Region Infrastructure
# ===========================================

terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.30"
    }
  }

  backend "s3" {
    bucket         = "rideflow-terraform-state-992382449461"
    key            = "multi-region/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "rideflow-terraform-locks"
    encrypt        = true
  }
}

provider "aws" {
  alias  = "primary"
  region = var.primary_region
}

provider "aws" {
  alias  = "secondary"
  region = var.secondary_region
}

locals {
  common_tags = {
    Project     = "RideFlow"
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

module "primary_region" {
  source = "./modules/regional-infrastructure"
  providers = { aws = aws.primary }

  resource_prefix = "${var.project_name}-${var.environment}-primary"
  environment     = var.environment
  tags            = local.common_tags
  aws_region      = var.primary_region
  is_primary      = true
}

module "secondary_region" {
  source = "./modules/regional-infrastructure"
  providers = { aws = aws.secondary }

  resource_prefix = "${var.project_name}-${var.environment}-secondary"
  environment     = var.environment
  tags            = local.common_tags
  aws_region      = var.secondary_region
  is_primary      = false
}

resource "aws_route53_health_check" "primary" {
  fqdn              = module.primary_region.alb_dns_name
  port              = 443
  type              = "HTTPS"
  resource_path     = "/health"
  failure_threshold = 3
  request_interval  = 30

  tags = local.common_tags
}

resource "aws_route53_health_check" "secondary" {
  fqdn              = module.secondary_region.alb_dns_name
  port              = 443
  type              = "HTTPS"
  resource_path     = "/health"
  failure_threshold = 3
  request_interval  = 30

  tags = local.common_tags
}
