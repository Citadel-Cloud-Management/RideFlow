# ===========================================
# Backup Module Variables (AWS Backup)
# ===========================================
# SRE-001 & SRE-002 ENHANCEMENTS:
# - Cross-region DR configuration
# - Enhanced retention policies
# - SLA metrics and reporting
# ===========================================

# ---------------------------------------------
# Core Configuration
# ---------------------------------------------
variable "resource_prefix" {
  description = "Prefix for resource naming"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
}

# ---------------------------------------------
# Region Configuration
# ---------------------------------------------
variable "primary_region" {
  description = "Primary AWS region for backups"
  type        = string
  default     = "us-east-1"
}

variable "dr_region" {
  description = "Disaster Recovery AWS region for cross-region backups"
  type        = string
  default     = "us-west-2"
}

# ---------------------------------------------
# Encryption Configuration
# ---------------------------------------------
variable "kms_key_arn" {
  description = "KMS key ARN for encrypting primary backup vault"
  type        = string
  default     = null
}

variable "dr_kms_key_arn" {
  description = "KMS key ARN for encrypting DR backup vault (in DR region)"
  type        = string
  default     = null
}

# ---------------------------------------------
# Retention Configuration
# ---------------------------------------------
variable "backup_retention_days" {
  description = "Number of days to retain daily backups in primary vault"
  type        = number
  default     = 35
}

variable "dr_backup_retention_days" {
  description = "Number of days to retain daily backups in DR vault"
  type        = number
  default     = 60
}

variable "hourly_backup_retention_days" {
  description = "Number of days to retain hourly backups"
  type        = number
  default     = 7
}

variable "weekly_backup_retention_days" {
  description = "Number of days to retain weekly backups"
  type        = number
  default     = 90
}

variable "monthly_backup_retention_days" {
  description = "Number of days to retain monthly backups"
  type        = number
  default     = 365
}

variable "cold_storage_after_days" {
  description = "Number of days before moving backups to cold storage"
  type        = number
  default     = 30
}

# ---------------------------------------------
# Vault Lock Configuration (Compliance)
# ---------------------------------------------
variable "enable_vault_lock" {
  description = "Enable vault lock for compliance"
  type        = bool
  default     = false
}

variable "min_retention_days" {
  description = "Minimum retention days for vault lock"
  type        = number
  default     = 7
}

variable "max_retention_days" {
  description = "Maximum retention days for vault lock"
  type        = number
  default     = 365
}

# ---------------------------------------------
# Resource ARNs for Backup
# ---------------------------------------------
variable "rds_arn" {
  description = "RDS instance ARN for backup"
  type        = string
  default     = ""
}

variable "documentdb_arn" {
  description = "DocumentDB cluster ARN for backup"
  type        = string
  default     = ""
}

# ---------------------------------------------
# Reporting Configuration
# ---------------------------------------------
variable "reports_bucket_name" {
  description = "S3 bucket name for backup reports"
  type        = string
  default     = "rideflow-backup-reports"
}

# ---------------------------------------------
# SLA Configuration
# ---------------------------------------------
variable "rto_target_hours" {
  description = "Recovery Time Objective target in hours"
  type        = number
  default     = 4
}

variable "rpo_target_hours" {
  description = "Recovery Point Objective target in hours"
  type        = number
  default     = 1
}
