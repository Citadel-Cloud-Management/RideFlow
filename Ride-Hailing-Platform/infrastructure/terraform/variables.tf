# ===========================================
# RideFlow Terraform Variables
# AWS Configuration
# ===========================================

# ===========================================
# GENERAL
# ===========================================
variable "project_name" {
  description = "Project name for resource naming"
  type        = string
  default     = "rideflow"
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "Environment must be dev, staging, or prod."
  }
}

variable "aws_region" {
  description = "AWS region for resources"
  type        = string
  default     = "us-east-1"
}

variable "aws_account_id" {
  description = "AWS Account ID - Must be provided via terraform.tfvars or environment variable"
  type        = string
  # Security: No default - must be explicitly provided
  sensitive   = true
}

variable "owner" {
  description = "Owner of the resources"
  type        = string
  default     = "platform-team"
}

# ===========================================
# NETWORKING (VPC)
# ===========================================
variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24", "10.0.3.0/24"]
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets (EKS nodes)"
  type        = list(string)
  default     = ["10.0.10.0/24", "10.0.11.0/24", "10.0.12.0/24"]
}

variable "database_subnet_cidrs" {
  description = "CIDR blocks for database subnets"
  type        = list(string)
  default     = ["10.0.20.0/24", "10.0.21.0/24", "10.0.22.0/24"]
}

# ===========================================
# KUBERNETES (EKS)
# ===========================================
variable "kubernetes_version" {
  description = "Kubernetes version for EKS"
  type        = string
  default     = "1.28"
}

variable "eks_node_instance_types" {
  description = "Instance types for EKS node groups"
  type        = list(string)
  default     = ["m5.xlarge"]
}

variable "eks_desired_capacity" {
  description = "Desired number of nodes in the EKS node group"
  type        = number
  default     = 3
}

variable "eks_min_size" {
  description = "Minimum number of nodes in the EKS node group"
  type        = number
  default     = 3
}

variable "eks_max_size" {
  description = "Maximum number of nodes in the EKS node group"
  type        = number
  default     = 10
}

# ===========================================
# DATABASE (RDS PostgreSQL)
# ===========================================
variable "postgres_admin_login" {
  description = "Administrator username for PostgreSQL"
  type        = string
  default     = "rideflow_admin"
}

variable "postgres_instance_class" {
  description = "Instance class for RDS PostgreSQL"
  type        = string
  default     = "db.r5.xlarge"
}

variable "postgres_storage_gb" {
  description = "Storage size in GB for PostgreSQL"
  type        = number
  default     = 128
}

# ===========================================
# CACHE (ElastiCache Redis)
# ===========================================
variable "elasticache_node_type" {
  description = "Node type for ElastiCache Redis"
  type        = string
  default     = "cache.r5.large"
}

variable "elasticache_num_cache_nodes" {
  description = "Number of cache nodes in the ElastiCache cluster"
  type        = number
  default     = 2
}

# ===========================================
# CDN (CloudFront)
# ===========================================
variable "custom_domains" {
  description = "Custom domains for CloudFront"
  type        = list(string)
  default     = []
}

# ===========================================
# MONITORING (CloudWatch)
# ===========================================
variable "log_retention_days" {
  description = "Log retention period in days"
  type        = number
  default     = 30
}

variable "alert_email_recipients" {
  description = "Email addresses for alert notifications"
  type        = list(string)
  default     = []
}

# ===========================================
# CI/CD CONFIGURATION (CodePipeline & CodeBuild)
# ===========================================
variable "enable_cicd" {
  description = "Enable CI/CD pipeline resources"
  type        = bool
  default     = true
}

variable "github_repo" {
  description = "GitHub repository in format 'owner/repo'"
  type        = string
  default     = "rideflow/rideflow-platform"
}

variable "github_branch" {
  description = "GitHub branch to trigger pipeline"
  type        = string
  default     = "main"
}

variable "staging_namespace" {
  description = "Kubernetes namespace for staging deployments"
  type        = string
  default     = "staging"
}

variable "prod_namespace" {
  description = "Kubernetes namespace for production deployments"
  type        = string
  default     = "production"
}

variable "cicd_build_compute_type" {
  description = "CodeBuild compute type for CI/CD"
  type        = string
  default     = "BUILD_GENERAL1_MEDIUM"
}

variable "cicd_approval_emails" {
  description = "Email addresses for manual approval notifications"
  type        = list(string)
  default     = []
}
