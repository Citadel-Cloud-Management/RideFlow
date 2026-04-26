# ===========================================
# RideFlow Terraform Variables (AWS)
# ===========================================

# ===========================================
# GENERAL
# ===========================================
variable "aws_region" {
  description = "AWS region for resources"
  type        = string
  default     = "us-east-1"
}

variable "aws_account_id" {
  description = "AWS Account ID"
  type        = string
  default     = "992382449461"
}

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

variable "owner" {
  description = "Owner of the resources"
  type        = string
  default     = "platform-team"
}

# ===========================================
# NETWORKING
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
  description = "CIDR blocks for private subnets"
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
variable "eks_cluster_version" {
  description = "Kubernetes version for EKS"
  type        = string
  default     = "1.28"
}

variable "eks_node_instance_types" {
  description = "Instance types for EKS node groups"
  type        = list(string)
  default     = ["t3.large", "t3.xlarge"]
}

variable "eks_desired_capacity" {
  description = "Desired number of nodes in EKS node group"
  type        = number
  default     = 3
}

variable "eks_min_size" {
  description = "Minimum number of nodes in EKS node group"
  type        = number
  default     = 2
}

variable "eks_max_size" {
  description = "Maximum number of nodes in EKS node group"
  type        = number
  default     = 10
}

variable "enable_spot_instances" {
  description = "Enable spot instances for cost savings"
  type        = bool
  default     = true
}

# ===========================================
# DATABASE (RDS PostgreSQL)
# ===========================================
variable "postgres_admin_login" {
  description = "Administrator login for PostgreSQL"
  type        = string
  default     = "rideflow_admin"
}

variable "postgres_instance_class" {
  description = "Instance class for RDS PostgreSQL"
  type        = string
  default     = "db.r6g.large"
}

variable "postgres_allocated_storage" {
  description = "Allocated storage in GB for RDS"
  type        = number
  default     = 100
}

# ===========================================
# DATABASE (DocumentDB)
# ===========================================
variable "documentdb_instance_class" {
  description = "Instance class for DocumentDB"
  type        = string
  default     = "db.r6g.large"
}

variable "documentdb_instance_count" {
  description = "Number of DocumentDB instances"
  type        = number
  default     = 2
}

# ===========================================
# CACHE (ElastiCache Redis)
# ===========================================
variable "elasticache_node_type" {
  description = "Node type for ElastiCache Redis"
  type        = string
  default     = "cache.r6g.large"
}

variable "elasticache_num_cache_nodes" {
  description = "Number of cache nodes"
  type        = number
  default     = 2
}

# ===========================================
# MONITORING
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
# LOAD BALANCER / CDN
# ===========================================
variable "certificate_arn" {
  description = "ARN of ACM certificate for HTTPS"
  type        = string
  default     = ""
}

variable "custom_domains" {
  description = "Custom domain names"
  type        = list(string)
  default     = []
}

# ===========================================
# BACKUP CONFIGURATION
# ===========================================
variable "enable_backup" {
  description = "Enable AWS Backup for databases"
  type        = bool
  default     = true
}

variable "backup_retention_days" {
  description = "Number of days to retain backups"
  type        = number
  default     = 30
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
