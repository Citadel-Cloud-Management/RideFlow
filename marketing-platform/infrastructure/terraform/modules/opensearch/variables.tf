################################################################################
# OpenSearch Module Variables
################################################################################

#------------------------------------------------------------------------------
# Required Variables
#------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources (e.g., 'marketing-prod')"
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]*$", var.name_prefix))
    error_message = "Name prefix must start with a letter and only contain lowercase letters, numbers, and hyphens."
  }
}

variable "vpc_id" {
  description = "VPC ID where OpenSearch will be deployed"
  type        = string
}

variable "subnet_ids" {
  description = "List of subnet IDs for OpenSearch VPC deployment (private subnets recommended)"
  type        = list(string)

  validation {
    condition     = length(var.subnet_ids) >= 1
    error_message = "At least one subnet ID must be provided."
  }
}

variable "allowed_cidr_blocks" {
  description = "CIDR blocks allowed to access OpenSearch"
  type        = list(string)
}

#------------------------------------------------------------------------------
# OpenSearch Configuration
#------------------------------------------------------------------------------

variable "engine_version" {
  description = "OpenSearch engine version"
  type        = string
  default     = "OpenSearch_2.11"
}

variable "instance_type" {
  description = "Instance type for OpenSearch data nodes"
  type        = string
  default     = "r6g.large.search"
}

variable "instance_count" {
  description = "Number of data nodes in the cluster"
  type        = number
  default     = 2

  validation {
    condition     = var.instance_count >= 1 && var.instance_count <= 80
    error_message = "Instance count must be between 1 and 80."
  }
}

#------------------------------------------------------------------------------
# Dedicated Master Configuration
#------------------------------------------------------------------------------

variable "dedicated_master_enabled" {
  description = "Whether dedicated master nodes are enabled"
  type        = bool
  default     = false
}

variable "dedicated_master_type" {
  description = "Instance type for dedicated master nodes"
  type        = string
  default     = "r6g.large.search"
}

variable "dedicated_master_count" {
  description = "Number of dedicated master nodes (must be 3 or 5)"
  type        = number
  default     = 3

  validation {
    condition     = contains([3, 5], var.dedicated_master_count)
    error_message = "Dedicated master count must be 3 or 5."
  }
}

#------------------------------------------------------------------------------
# Warm Storage Configuration
#------------------------------------------------------------------------------

variable "warm_enabled" {
  description = "Whether to enable UltraWarm storage"
  type        = bool
  default     = false
}

variable "warm_type" {
  description = "Instance type for UltraWarm nodes"
  type        = string
  default     = "ultrawarm1.medium.search"
}

variable "warm_count" {
  description = "Number of UltraWarm nodes"
  type        = number
  default     = 2
}

#------------------------------------------------------------------------------
# EBS Configuration
#------------------------------------------------------------------------------

variable "ebs_volume_size" {
  description = "Size of EBS volumes in GB"
  type        = number
  default     = 100

  validation {
    condition     = var.ebs_volume_size >= 10 && var.ebs_volume_size <= 16384
    error_message = "EBS volume size must be between 10 and 16384 GB."
  }
}

variable "ebs_volume_type" {
  description = "Type of EBS volumes (gp2, gp3, io1)"
  type        = string
  default     = "gp3"

  validation {
    condition     = contains(["gp2", "gp3", "io1"], var.ebs_volume_type)
    error_message = "EBS volume type must be gp2, gp3, or io1."
  }
}

variable "ebs_iops" {
  description = "IOPS for gp3 or io1 volumes"
  type        = number
  default     = 3000

  validation {
    condition     = var.ebs_iops >= 3000 && var.ebs_iops <= 16000
    error_message = "EBS IOPS must be between 3000 and 16000."
  }
}

variable "ebs_throughput" {
  description = "Throughput in MiB/s for gp3 volumes"
  type        = number
  default     = 125

  validation {
    condition     = var.ebs_throughput >= 125 && var.ebs_throughput <= 1000
    error_message = "EBS throughput must be between 125 and 1000 MiB/s."
  }
}

#------------------------------------------------------------------------------
# Encryption Configuration
#------------------------------------------------------------------------------

variable "encrypt_at_rest" {
  description = "Whether to enable encryption at rest"
  type        = bool
  default     = true
}

variable "node_to_node_encryption" {
  description = "Whether to enable node-to-node encryption"
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "KMS key ARN for encryption (uses AWS managed key if not specified)"
  type        = string
  default     = null
}

#------------------------------------------------------------------------------
# High Availability Configuration
#------------------------------------------------------------------------------

variable "zone_awareness" {
  description = "Whether to enable zone awareness for HA"
  type        = bool
  default     = true
}

#------------------------------------------------------------------------------
# Advanced Security Configuration
#------------------------------------------------------------------------------

variable "advanced_security_enabled" {
  description = "Whether to enable fine-grained access control"
  type        = bool
  default     = true
}

variable "internal_user_database_enabled" {
  description = "Whether to enable internal user database for authentication"
  type        = bool
  default     = true
}

variable "master_user_name" {
  description = "Master user name for internal user database"
  type        = string
  default     = "admin"
  sensitive   = true
}

variable "master_user_password" {
  description = "Master user password for internal user database (min 8 chars, must include uppercase, lowercase, number, special char)"
  type        = string
  default     = null
  sensitive   = true
}

variable "master_user_arn" {
  description = "ARN of IAM user/role for master user (used when internal_user_database_enabled is false)"
  type        = string
  default     = null
}

#------------------------------------------------------------------------------
# Custom Endpoint Configuration
#------------------------------------------------------------------------------

variable "custom_endpoint_enabled" {
  description = "Whether to enable custom endpoint"
  type        = bool
  default     = false
}

variable "custom_endpoint" {
  description = "Custom domain endpoint (e.g., search.example.com)"
  type        = string
  default     = null
}

variable "custom_endpoint_certificate_arn" {
  description = "ACM certificate ARN for custom endpoint"
  type        = string
  default     = null
}

#------------------------------------------------------------------------------
# Cognito Authentication Configuration
#------------------------------------------------------------------------------

variable "cognito_enabled" {
  description = "Whether to enable Cognito authentication for Dashboards"
  type        = bool
  default     = false
}

variable "cognito_identity_pool_id" {
  description = "Cognito Identity Pool ID"
  type        = string
  default     = null
}

variable "cognito_role_arn" {
  description = "IAM role ARN for Cognito authentication"
  type        = string
  default     = null
}

variable "cognito_user_pool_id" {
  description = "Cognito User Pool ID"
  type        = string
  default     = null
}

#------------------------------------------------------------------------------
# Advanced Options
#------------------------------------------------------------------------------

variable "fielddata_cache_size" {
  description = "Percentage of Java heap space for field data cache"
  type        = string
  default     = "20"
}

variable "max_clause_count" {
  description = "Maximum number of clauses in a boolean query"
  type        = string
  default     = "1024"
}

#------------------------------------------------------------------------------
# Auto-Tune Configuration
#------------------------------------------------------------------------------

variable "auto_tune_enabled" {
  description = "Whether to enable Auto-Tune"
  type        = bool
  default     = true
}

variable "auto_tune_maintenance_schedule" {
  description = "Auto-Tune maintenance schedule configuration"
  type = object({
    start_at        = string
    duration_value  = number
    duration_unit   = string
    cron_expression = string
  })
  default = null
}

#------------------------------------------------------------------------------
# Logging Configuration
#------------------------------------------------------------------------------

variable "logging_enabled" {
  description = "Whether to enable CloudWatch logging"
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Number of days to retain CloudWatch logs"
  type        = number
  default     = 30

  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1827, 3653], var.log_retention_days)
    error_message = "Log retention days must be a valid CloudWatch retention period."
  }
}

#------------------------------------------------------------------------------
# Monitoring and Alarms
#------------------------------------------------------------------------------

variable "create_cloudwatch_alarms" {
  description = "Whether to create CloudWatch alarms for monitoring"
  type        = bool
  default     = true
}

variable "alarm_sns_topic_arns" {
  description = "List of SNS topic ARNs for alarm notifications"
  type        = list(string)
  default     = []
}

variable "free_storage_space_threshold" {
  description = "Free storage space threshold in MB for alarm"
  type        = number
  default     = 10240 # 10 GB
}

variable "cpu_utilization_threshold" {
  description = "CPU utilization threshold percentage for alarm"
  type        = number
  default     = 80
}

variable "jvm_memory_pressure_threshold" {
  description = "JVM memory pressure threshold percentage for alarm"
  type        = number
  default     = 80
}

#------------------------------------------------------------------------------
# Tags
#------------------------------------------------------------------------------

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}
