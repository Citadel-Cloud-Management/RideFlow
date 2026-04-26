# ===========================================
# RideFlow AWS Infrastructure Variables
# ===========================================

# ===========================================
# GENERAL
# ===========================================

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "Environment must be dev, staging, or prod."
  }
}

variable "aws_region" {
  description = "AWS region"
  type        = string
  default     = "us-east-1"
}

variable "assume_role_arn" {
  description = "IAM Role ARN to assume for Terraform operations"
  type        = string
  default     = ""
}

variable "external_id" {
  description = "External ID for cross-account assume role"
  type        = string
  default     = "RideFlowMigration2024"
}

variable "owner" {
  description = "Owner of the resources"
  type        = string
  default     = "platform-team"
}

variable "cost_center" {
  description = "Cost center for billing allocation"
  type        = string
  default     = "engineering"
}

variable "auto_shutdown" {
  description = "Enable auto-shutdown for non-prod resources"
  type        = string
  default     = "false"
}

variable "expiration_date" {
  description = "Expiration date for temporary resources (YYYY-MM-DD)"
  type        = string
  default     = ""
}

# ===========================================
# NETWORKING
# ===========================================

variable "vpc_cidr" {
  description = "CIDR block for VPC"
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

# ===========================================
# EKS
# ===========================================

variable "eks_cluster_version" {
  description = "Kubernetes version for EKS"
  type        = string
  default     = "1.29"
}

variable "eks_node_groups" {
  description = "EKS node group configurations"
  type = map(object({
    instance_types = list(string)
    capacity_type  = string
    min_size       = number
    max_size       = number
    desired_size   = number
    disk_size      = number
    labels         = map(string)
    taints = list(object({
      key    = string
      value  = string
      effect = string
    }))
  }))
  default = {
    spot = {
      instance_types = ["m6g.medium", "m6g.large", "t4g.medium", "t4g.large"]
      capacity_type  = "SPOT"
      min_size       = 0
      max_size       = 10
      desired_size   = 2
      disk_size      = 50
      labels = {
        "capacity-type" = "spot"
      }
      taints = []
    }
    on_demand = {
      instance_types = ["m6g.medium"]
      capacity_type  = "ON_DEMAND"
      min_size       = 1
      max_size       = 3
      desired_size   = 1
      disk_size      = 50
      labels = {
        "capacity-type" = "on-demand"
      }
      taints = []
    }
  }
}

variable "enable_karpenter" {
  description = "Enable Karpenter for node autoscaling"
  type        = bool
  default     = true
}

# ===========================================
# RDS
# ===========================================

variable "rds_engine_version" {
  description = "PostgreSQL engine version"
  type        = string
  default     = "15.4"
}

variable "rds_instance_class" {
  description = "RDS instance class"
  type        = string
  default     = "db.t4g.medium"
}

variable "rds_allocated_storage" {
  description = "Initial storage allocation in GB"
  type        = number
  default     = 50
}

variable "rds_max_allocated_storage" {
  description = "Maximum storage allocation in GB for autoscaling"
  type        = number
  default     = 200
}

variable "db_username" {
  description = "Database master username"
  type        = string
  default     = "rideflow_admin"
  sensitive   = true
}

variable "db_password" {
  description = "Database master password"
  type        = string
  sensitive   = true
}

# ===========================================
# ELASTICACHE (REDIS)
# ===========================================

variable "redis_node_type" {
  description = "ElastiCache node type"
  type        = string
  default     = "cache.t4g.medium"
}

variable "redis_num_nodes" {
  description = "Number of cache nodes"
  type        = number
  default     = 2
}

variable "redis_auth_token" {
  description = "Redis AUTH token for transit encryption"
  type        = string
  sensitive   = true
  default     = ""
}

# ===========================================
# MONITORING
# ===========================================

variable "alarm_email_endpoints" {
  description = "Email addresses for CloudWatch alarms"
  type        = list(string)
  default     = []
}

# ===========================================
# COST MANAGEMENT
# ===========================================

variable "monthly_budget_amount" {
  description = "Monthly budget amount in USD"
  type        = number
  default     = 5000
}

variable "budget_notification_emails" {
  description = "Email addresses for budget notifications"
  type        = list(string)
  default     = []
}

variable "finops_notification_email" {
  description = "FinOps team email for cost anomaly alerts"
  type        = string
  default     = ""
}

# ===========================================
# CDN (CLOUDFRONT)
# ===========================================

variable "acm_certificate_arn" {
  description = "ACM certificate ARN for CloudFront"
  type        = string
  default     = ""
}

variable "cdn_aliases" {
  description = "Custom domain aliases for CloudFront"
  type        = list(string)
  default     = []
}

# ===========================================
# COGNITO
# ===========================================

variable "google_oauth_client_id" {
  description = "Google OAuth client ID"
  type        = string
  default     = ""
  sensitive   = true
}

variable "google_oauth_client_secret" {
  description = "Google OAuth client secret"
  type        = string
  default     = ""
  sensitive   = true
}

variable "cognito_callback_urls" {
  description = "Callback URLs for Cognito web app"
  type        = list(string)
  default     = ["https://app.rideflow.io/callback"]
}

variable "cognito_logout_urls" {
  description = "Logout URLs for Cognito web app"
  type        = list(string)
  default     = ["https://app.rideflow.io/logout"]
}

variable "cognito_mobile_callback_urls" {
  description = "Callback URLs for Cognito mobile app"
  type        = list(string)
  default     = ["rideflow://callback"]
}

variable "cognito_mobile_logout_urls" {
  description = "Logout URLs for Cognito mobile app"
  type        = list(string)
  default     = ["rideflow://logout"]
}

variable "cognito_custom_domain" {
  description = "Custom domain for Cognito"
  type        = string
  default     = ""
}
