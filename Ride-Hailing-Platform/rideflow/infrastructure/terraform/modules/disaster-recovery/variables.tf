# =============================================================================
# RideFlow Disaster Recovery Module — Variables
# =============================================================================

# -----------------------------------------------------------------------------
# Core Configuration
# -----------------------------------------------------------------------------

variable "resource_prefix" {
  description = "Prefix for all resource names (e.g., rideflow-prod)"
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]*[a-z0-9]$", var.resource_prefix))
    error_message = "resource_prefix must be lowercase alphanumeric with hyphens."
  }
}

variable "environment" {
  description = "Deployment environment"
  type        = string

  validation {
    condition     = contains(["development", "staging", "production"], var.environment)
    error_message = "environment must be one of: development, staging, production."
  }
}

variable "tags" {
  description = "Common tags applied to all resources"
  type        = map(string)
  default     = {}
}

# -----------------------------------------------------------------------------
# RDS Configuration
# -----------------------------------------------------------------------------

variable "rds_cluster_arns" {
  description = "List of RDS cluster/instance ARNs to back up"
  type        = list(string)
  default     = []
}

variable "rds_source_instance_arn" {
  description = "ARN of the primary RDS instance for cross-region read replica (production only)"
  type        = string
  default     = ""
}

variable "dr_rds_instance_class" {
  description = "Instance class for the DR read replica"
  type        = string
  default     = "db.r6g.large"
}

variable "dr_rds_multi_az" {
  description = "Enable Multi-AZ for the DR read replica"
  type        = bool
  default     = false
}

variable "dr_db_subnet_group_name" {
  description = "DB subnet group name in the DR region"
  type        = string
  default     = ""
}

variable "dr_rds_security_group_ids" {
  description = "Security group IDs for the DR RDS instance"
  type        = list(string)
  default     = []
}

variable "dr_rds_monitoring_role_arn" {
  description = "IAM role ARN for RDS enhanced monitoring in DR region"
  type        = string
  default     = ""
}

variable "dr_rds_parameter_group_name" {
  description = "Parameter group name for the DR RDS instance"
  type        = string
  default     = "default.postgres15"
}

# -----------------------------------------------------------------------------
# S3 Replication Configuration
# -----------------------------------------------------------------------------

variable "s3_source_bucket_arns" {
  description = "List of source S3 bucket ARNs for replication policy"
  type        = list(string)
  default     = []
}

variable "s3_destination_bucket_arns" {
  description = "List of destination S3 bucket ARNs in DR region"
  type        = list(string)
  default     = []
}

variable "uploads_bucket_id" {
  description = "S3 bucket ID for user uploads (source for replication)"
  type        = string
  default     = ""
}

variable "uploads_destination_bucket_arn" {
  description = "S3 bucket ARN for uploads replication destination in DR region"
  type        = string
  default     = ""
}

variable "backups_bucket_id" {
  description = "S3 bucket ID for backups (source for replication)"
  type        = string
  default     = ""
}

variable "backups_destination_bucket_arn" {
  description = "S3 bucket ARN for backups replication destination in DR region"
  type        = string
  default     = ""
}

# -----------------------------------------------------------------------------
# DynamoDB Global Table Configuration
# -----------------------------------------------------------------------------

variable "enable_global_terraform_lock" {
  description = "Enable DynamoDB global table for Terraform state locking"
  type        = bool
  default     = true
}

variable "terraform_lock_table_name" {
  description = "Name for the DynamoDB Terraform lock table"
  type        = string
  default     = "rideflow-terraform-lock"
}

# -----------------------------------------------------------------------------
# Vault Lock Configuration (Compliance)
# -----------------------------------------------------------------------------

variable "enable_vault_lock" {
  description = "Enable vault lock for compliance on backup vaults"
  type        = bool
  default     = false
}

variable "vault_lock_min_retention_days" {
  description = "Minimum retention days enforced by vault lock"
  type        = number
  default     = 7
}

variable "vault_lock_max_retention_days" {
  description = "Maximum retention days enforced by vault lock"
  type        = number
  default     = 365
}

variable "vault_lock_changeable_days" {
  description = "Number of days the vault lock is changeable before becoming immutable"
  type        = number
  default     = 3
}

# -----------------------------------------------------------------------------
# Notification Configuration
# -----------------------------------------------------------------------------

variable "dr_notification_emails" {
  description = "Email addresses for DR event notifications"
  type        = list(string)
  default     = []
}

# -----------------------------------------------------------------------------
# DR Region EKS Configuration (used by failover scripts)
# -----------------------------------------------------------------------------

variable "dr_eks_cluster_name" {
  description = "Name of the EKS cluster in the DR region"
  type        = string
  default     = ""
}

variable "dr_alb_dns_name" {
  description = "DNS name of the ALB in the DR region"
  type        = string
  default     = ""
}

variable "dr_alb_hosted_zone_id" {
  description = "Route53 hosted zone ID for the DR ALB"
  type        = string
  default     = ""
}

# -----------------------------------------------------------------------------
# Route53 Configuration
# -----------------------------------------------------------------------------

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for the primary domain"
  type        = string
  default     = ""
}

variable "route53_domain_name" {
  description = "Primary domain name (e.g., api.rideflow.io)"
  type        = string
  default     = ""
}
