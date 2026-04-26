################################################################################
# RDS Aurora PostgreSQL Serverless v2 Module - Variables
# Marketing SaaS Platform - AWS Native Only
################################################################################

variable "name_prefix" {
  description = "Prefix for all resource names"
  type        = string

  validation {
    condition     = length(var.name_prefix) > 0 && length(var.name_prefix) <= 32
    error_message = "Name prefix must be between 1 and 32 characters."
  }
}

variable "vpc_id" {
  description = "VPC ID where the Aurora cluster will be deployed"
  type        = string

  validation {
    condition     = can(regex("^vpc-", var.vpc_id))
    error_message = "VPC ID must be a valid AWS VPC identifier starting with 'vpc-'."
  }
}

variable "database_subnet_ids" {
  description = "List of subnet IDs for the Aurora DB subnet group"
  type        = list(string)

  validation {
    condition     = length(var.database_subnet_ids) >= 2
    error_message = "At least 2 subnet IDs are required for high availability."
  }
}

variable "allowed_cidr_blocks" {
  description = "List of CIDR blocks allowed to connect to the Aurora cluster"
  type        = list(string)

  validation {
    condition     = length(var.allowed_cidr_blocks) > 0
    error_message = "At least one CIDR block must be specified."
  }
}

variable "engine_version" {
  description = "Aurora PostgreSQL engine version"
  type        = string
  default     = "15.4"

  validation {
    condition     = can(regex("^15\\.", var.engine_version))
    error_message = "Engine version must be PostgreSQL 15.x for this module."
  }
}

variable "serverless_min_acu" {
  description = "Minimum Aurora Capacity Units (ACUs) for Serverless v2 scaling (0.5 to 128)"
  type        = number
  default     = 0.5

  validation {
    condition     = var.serverless_min_acu >= 0.5 && var.serverless_min_acu <= 128
    error_message = "Serverless minimum ACU must be between 0.5 and 128."
  }
}

variable "serverless_max_acu" {
  description = "Maximum Aurora Capacity Units (ACUs) for Serverless v2 scaling (1 to 128)"
  type        = number
  default     = 16

  validation {
    condition     = var.serverless_max_acu >= 1 && var.serverless_max_acu <= 128
    error_message = "Serverless maximum ACU must be between 1 and 128."
  }
}

variable "database_name" {
  description = "Name of the default database to create"
  type        = string
  default     = "marketing_platform"

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9_]*$", var.database_name))
    error_message = "Database name must start with a letter and contain only alphanumeric characters and underscores."
  }
}

variable "master_username" {
  description = "Master username for the Aurora cluster"
  type        = string
  default     = "platform_admin"

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9_]*$", var.master_username)) && var.master_username != "admin" && var.master_username != "postgres"
    error_message = "Master username must start with a letter, contain only alphanumeric characters and underscores, and cannot be 'admin' or 'postgres'."
  }
}

variable "kms_key_arn" {
  description = "ARN of the KMS key for encryption at rest"
  type        = string

  validation {
    condition     = can(regex("^arn:aws:kms:", var.kms_key_arn))
    error_message = "KMS key ARN must be a valid AWS KMS key ARN."
  }
}

variable "backup_retention" {
  description = "Number of days to retain automated backups (1-35)"
  type        = number
  default     = 7

  validation {
    condition     = var.backup_retention >= 1 && var.backup_retention <= 35
    error_message = "Backup retention must be between 1 and 35 days."
  }
}

variable "deletion_protection" {
  description = "Enable deletion protection for the Aurora cluster"
  type        = bool
  default     = true
}

variable "enable_performance_insights" {
  description = "Enable Performance Insights for the Aurora cluster"
  type        = bool
  default     = true
}

variable "instance_count" {
  description = "Number of Aurora Serverless v2 instances to create"
  type        = number
  default     = 2

  validation {
    condition     = var.instance_count >= 1 && var.instance_count <= 15
    error_message = "Instance count must be between 1 and 15."
  }
}

variable "tags" {
  description = "Additional tags to apply to all resources"
  type        = map(string)
  default     = {}
}
