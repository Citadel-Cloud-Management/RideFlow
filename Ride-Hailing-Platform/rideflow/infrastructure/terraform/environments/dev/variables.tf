# ===========================================
# Dev Environment — Variables
# ===========================================

# ---------------------------------------------
# General
# ---------------------------------------------

variable "aws_region" {
  description = "AWS region for all resources"
  type        = string
  default     = "us-east-1"
}

variable "aws_account_id" {
  description = "AWS account ID"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
  default     = "dev"
}

variable "resource_prefix" {
  description = "Prefix for resource naming"
  type        = string
  default     = "rideflow-dev"
}

# ---------------------------------------------
# Networking
# ---------------------------------------------

variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

variable "availability_zones" {
  description = "Availability zones to use"
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.0.1.0/24", "10.0.2.0/24"]
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets"
  type        = list(string)
  default     = ["10.0.10.0/24", "10.0.11.0/24"]
}

variable "database_subnet_cidrs" {
  description = "CIDR blocks for database subnets"
  type        = list(string)
  default     = ["10.0.20.0/24", "10.0.21.0/24"]
}

# ---------------------------------------------
# EKS (Compute)
# ---------------------------------------------

variable "eks_cluster_version" {
  description = "Kubernetes version for EKS"
  type        = string
  default     = "1.29"
}

variable "eks_node_instance_types" {
  description = "Instance types for EKS node groups"
  type        = list(string)
  default     = ["t3.medium"]
}

variable "eks_desired_capacity" {
  description = "Desired number of EKS worker nodes"
  type        = number
  default     = 2
}

variable "eks_min_size" {
  description = "Minimum number of EKS worker nodes"
  type        = number
  default     = 1
}

variable "eks_max_size" {
  description = "Maximum number of EKS worker nodes"
  type        = number
  default     = 3
}

variable "enable_spot_instances" {
  description = "Enable spot instances for EKS"
  type        = bool
  default     = false
}

# ---------------------------------------------
# Database (RDS + DocumentDB)
# ---------------------------------------------

variable "postgres_admin_login" {
  description = "PostgreSQL admin username"
  type        = string
  default     = "rideflow_admin"
}

variable "postgres_instance_class" {
  description = "RDS instance class"
  type        = string
  default     = "db.t3.medium"
}

variable "postgres_allocated_storage" {
  description = "RDS allocated storage in GB"
  type        = number
  default     = 20
}

variable "documentdb_instance_class" {
  description = "DocumentDB instance class"
  type        = string
  default     = "db.t3.medium"
}

variable "documentdb_instance_count" {
  description = "Number of DocumentDB instances"
  type        = number
  default     = 1
}

# ---------------------------------------------
# Cache (ElastiCache Redis)
# ---------------------------------------------

variable "elasticache_node_type" {
  description = "ElastiCache node type"
  type        = string
  default     = "cache.t3.micro"
}

variable "elasticache_num_cache_nodes" {
  description = "Number of ElastiCache nodes"
  type        = number
  default     = 1
}

# ---------------------------------------------
# MSK (Kafka)
# ---------------------------------------------

variable "msk_instance_type" {
  description = "MSK broker instance type"
  type        = string
  default     = "kafka.t3.small"
}

variable "msk_broker_count" {
  description = "Number of MSK broker nodes"
  type        = number
  default     = 2
}

variable "msk_ebs_volume_size" {
  description = "EBS volume size per MSK broker in GiB"
  type        = number
  default     = 20
}

variable "msk_sasl_scram_password" {
  description = "SASL/SCRAM password for MSK authentication"
  type        = string
  sensitive   = true
}

# ---------------------------------------------
# OpenSearch
# ---------------------------------------------

variable "opensearch_instance_type" {
  description = "OpenSearch instance type"
  type        = string
  default     = "t3.small.search"
}

variable "opensearch_instance_count" {
  description = "Number of OpenSearch data nodes"
  type        = number
  default     = 1
}

variable "opensearch_ebs_volume_size" {
  description = "EBS volume size per OpenSearch node in GiB"
  type        = number
  default     = 20
}

variable "opensearch_dedicated_master_enabled" {
  description = "Enable dedicated master nodes for OpenSearch"
  type        = bool
  default     = false
}

variable "opensearch_master_user_password" {
  description = "Master user password for OpenSearch"
  type        = string
  sensitive   = true
}

# ---------------------------------------------
# Feature Flags
# ---------------------------------------------

variable "enable_cdn" {
  description = "Enable CloudFront CDN"
  type        = bool
  default     = false
}

variable "enable_waf" {
  description = "Enable WAF on ALB"
  type        = bool
  default     = false
}

variable "enable_backup" {
  description = "Enable AWS Backup"
  type        = bool
  default     = false
}

variable "enable_cloudtrail" {
  description = "Enable CloudTrail"
  type        = bool
  default     = false
}

# ---------------------------------------------
# SES
# ---------------------------------------------

variable "ses_domain_name" {
  description = "Domain name for SES"
  type        = string
  default     = "dev.rideflow.com"
}

# ---------------------------------------------
# Budget
# ---------------------------------------------

variable "budget_alert_emails" {
  description = "Email addresses for budget alerts"
  type        = list(string)
  default     = []
}

variable "allowed_cors_origins" {
  description = "Allowed CORS origins"
  type        = list(string)
  default     = ["*"]
}
