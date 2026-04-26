# ===========================================
# Production Environment — Terraform Backend
# ===========================================
# State: S3 + DynamoDB locking
# Key:   rideflow/prod/terraform.tfstate
#
# SECURITY:
#   - Encryption enabled
#   - State locking via DynamoDB — never use -lock=false
#   - Separate IAM credentials recommended
# ===========================================

terraform {
  required_version = ">= 1.5.0"

  backend "s3" {
    bucket         = "rideflow-terraform-state-992382449461"
    key            = "rideflow/prod/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "rideflow-terraform-locks"
    encrypt        = true
  }

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "RideFlow"
      Environment = "prod"
      ManagedBy   = "Terraform"
    }
  }
}
