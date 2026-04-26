# ===========================================
# Production Environment — Variables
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
  default     = "prod"
}

variable "resource_prefix" {
  description = "Prefix for resource naming"
  type        = string
  default     = "rideflow-prod"
}

# ---------------------------------------------
# Networking
# ---------------------------------------------

variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.2.0.0/16"
}

variable "availability_zones" {
  description = "Availability zones to use"
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b", "us-east-1c"]
}

variable "public_subnet_cidrs" {
  description = "CIDR blocks for public subnets"
  type        = list(string)
  default     = ["10.2.1.0/24", "10.2.2.0/24", "10.2.3.0/24"]
}

variable "private_subnet_cidrs" {
  description = "CIDR blocks for private subnets"
  type        = list(string)
  default     = ["10.2.10.0/24", "10.2.11.0/24", "10.2.12.0/24"]
}

variable "database_subnet_cidrs" {
  description = "CIDR blocks for database subnets"
  type        = list(string)
  default     = ["10.2.20.0/24", "10.2.21.0/24", "10.2.22.0/24"]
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
  default     = ["m5.xlarge"]
}

variable "eks_desired_capacity" {
  description = "Desired number of EKS worker nodes"
  type        = number
  default     = 3
}

variable "eks_min_size" {
  description = "Minimum number of EKS worker nodes"
  type        = number
  default     = 3
}

variable "eks_max_size" {
  description = "Maximum number of EKS worker nodes (Karpenter manages scaling)"
  type        = number
  default     = 10
}

variable "enable_spot_instances" {
  description = "Enable spot instances for EKS (30% mix in prod)"
  type        = bool
  default     = true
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
  default     = "db.r6g.xlarge"
}

variable "postgres_allocated_storage" {
  description = "RDS allocated storage in GB"
  type        = number
  default     = 100
}

variable "documentdb_instance_class" {
  description = "DocumentDB instance class"
  type        = string
  default     = "db.r6g.xlarge"
}

variable "documentdb_instance_count" {
  description = "Number of DocumentDB instances"
  type        = number
  default     = 3
}

# ---------------------------------------------
# Cache (ElastiCache Redis)
# ---------------------------------------------

variable "elasticache_node_type" {
  description = "ElastiCache node type"
  type        = string
  default     = "cache.r6g.xlarge"
}

variable "elasticache_num_cache_nodes" {
  description = "Number of ElastiCache nodes (cluster mode)"
  type        = number
  default     = 3
}

# ---------------------------------------------
# MSK (Kafka)
# ---------------------------------------------

variable "msk_instance_type" {
  description = "MSK broker instance type"
  type        = string
  default     = "kafka.m5.large"
}

variable "msk_broker_count" {
  description = "Number of MSK broker nodes"
  type        = number
  default     = 3
}

variable "msk_ebs_volume_size" {
  description = "EBS volume size per MSK broker in GiB"
  type        = number
  default     = 100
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
  description = "OpenSearch data node instance type"
  type        = string
  default     = "r6g.large.search"
}

variable "opensearch_instance_count" {
  description = "Number of OpenSearch data nodes"
  type        = number
  default     = 3
}

variable "opensearch_ebs_volume_size" {
  description = "EBS volume size per OpenSearch node in GiB"
  type        = number
  default     = 100
}

variable "opensearch_dedicated_master_enabled" {
  description = "Enable dedicated master nodes for OpenSearch"
  type        = bool
  default     = true
}

variable "opensearch_master_instance_type" {
  description = "OpenSearch dedicated master node instance type"
  type        = string
  default     = "m6g.large.search"
}

variable "opensearch_master_instance_count" {
  description = "Number of OpenSearch dedicated master nodes"
  type        = number
  default     = 3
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
  default     = true
}

variable "enable_waf" {
  description = "Enable WAF on ALB and CDN"
  type        = bool
  default     = true
}

variable "enable_backup" {
  description = "Enable AWS Backup with 30-day retention"
  type        = bool
  default     = true
}

variable "enable_cloudtrail" {
  description = "Enable CloudTrail for audit logging"
  type        = bool
  default     = true
}

# ---------------------------------------------
# SES
# ---------------------------------------------

variable "ses_domain_name" {
  description = "Domain name for SES"
  type        = string
  default     = "rideflow.com"
}

# ---------------------------------------------
# TLS
# ---------------------------------------------

variable "certificate_arn" {
  description = "ACM certificate ARN for HTTPS on ALB"
  type        = string
  default     = ""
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
  default     = ["https://rideflow.com", "https://www.rideflow.com"]
}
