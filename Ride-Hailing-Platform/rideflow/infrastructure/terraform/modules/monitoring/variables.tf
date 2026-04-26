# ===========================================
# Monitoring Module Variables (AWS CloudWatch)
# ===========================================
# SRE-001 & SRE-002 Updates:
# - Added DR metrics dashboard support
# - Cross-region monitoring configuration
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
variable "aws_region" {
  description = "Primary AWS region"
  type        = string
}

variable "dr_region" {
  description = "DR AWS region for cross-region monitoring"
  type        = string
  default     = "us-west-2"
}

# ---------------------------------------------
# Infrastructure Resources
# ---------------------------------------------
variable "eks_cluster_name" {
  description = "Name of the EKS cluster"
  type        = string
}

variable "rds_instance_id" {
  description = "RDS instance identifier"
  type        = string
}

variable "elasticache_id" {
  description = "ElastiCache cluster ID"
  type        = string
}

# ---------------------------------------------
# Backup/DR Configuration
# ---------------------------------------------
variable "backup_vault_name" {
  description = "Name of the AWS Backup vault for DR metrics"
  type        = string
  default     = ""
}

variable "dr_backup_vault_name" {
  description = "Name of the DR AWS Backup vault"
  type        = string
  default     = ""
}

# ---------------------------------------------
# SLA Targets
# ---------------------------------------------
variable "rto_target_minutes" {
  description = "Recovery Time Objective target in minutes"
  type        = number
  default     = 60
}

variable "rpo_target_minutes" {
  description = "Recovery Point Objective target in minutes"
  type        = number
  default     = 5
}

variable "backup_sla_target_percent" {
  description = "Backup SLA target percentage"
  type        = number
  default     = 99
}

variable "dr_drill_max_interval_days" {
  description = "Maximum days between DR drills before alerting"
  type        = number
  default     = 45
}
