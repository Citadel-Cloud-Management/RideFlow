#------------------------------------------------------------------------------
# ElastiCache Redis Module - Variables
# Marketing SaaS Platform
#------------------------------------------------------------------------------

#------------------------------------------------------------------------------
# Required Variables
#------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources (e.g., 'marketing-prod')"
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+$", var.name_prefix))
    error_message = "name_prefix must contain only lowercase letters, numbers, and hyphens"
  }
}

variable "vpc_id" {
  description = "ID of the VPC where ElastiCache will be deployed"
  type        = string

  validation {
    condition     = can(regex("^vpc-[a-z0-9]+$", var.vpc_id))
    error_message = "vpc_id must be a valid VPC ID (e.g., vpc-12345678)"
  }
}

variable "cache_subnet_ids" {
  description = "List of subnet IDs for the ElastiCache subnet group"
  type        = list(string)

  validation {
    condition     = length(var.cache_subnet_ids) >= 2
    error_message = "At least 2 subnet IDs are required for high availability"
  }
}

variable "allowed_cidr_blocks" {
  description = "List of CIDR blocks allowed to access the Redis cluster"
  type        = list(string)

  validation {
    condition     = length(var.allowed_cidr_blocks) > 0
    error_message = "At least one CIDR block must be specified"
  }
}

#------------------------------------------------------------------------------
# Engine Configuration
#------------------------------------------------------------------------------

variable "engine_version" {
  description = "Redis engine version"
  type        = string
  default     = "7.0"

  validation {
    condition     = can(regex("^[0-9]+\\.[0-9]+$", var.engine_version))
    error_message = "engine_version must be in format 'X.Y' (e.g., '7.0')"
  }
}

variable "node_type" {
  description = "ElastiCache node type (e.g., cache.r6g.large)"
  type        = string
  default     = "cache.r6g.large"

  validation {
    condition     = can(regex("^cache\\.[a-z0-9]+\\.[a-z0-9]+$", var.node_type))
    error_message = "node_type must be a valid ElastiCache node type (e.g., cache.r6g.large)"
  }
}

variable "num_cache_clusters" {
  description = "Number of cache clusters (nodes) in the replication group"
  type        = number
  default     = 2

  validation {
    condition     = var.num_cache_clusters >= 1 && var.num_cache_clusters <= 6
    error_message = "num_cache_clusters must be between 1 and 6"
  }
}

#------------------------------------------------------------------------------
# Encryption Configuration
#------------------------------------------------------------------------------

variable "at_rest_encryption" {
  description = "Enable encryption at rest"
  type        = bool
  default     = true
}

variable "transit_encryption" {
  description = "Enable encryption in transit (TLS)"
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "ARN of the KMS key for at-rest encryption (uses AWS managed key if not specified)"
  type        = string
  default     = null

  validation {
    condition     = var.kms_key_arn == null || can(regex("^arn:aws:kms:", var.kms_key_arn))
    error_message = "kms_key_arn must be a valid KMS key ARN"
  }
}

variable "auth_token" {
  description = "Auth token (password) for Redis authentication (auto-generated if not provided)"
  type        = string
  default     = null
  sensitive   = true

  validation {
    condition     = var.auth_token == null || (length(var.auth_token) >= 16 && length(var.auth_token) <= 128)
    error_message = "auth_token must be between 16 and 128 characters if provided"
  }
}

#------------------------------------------------------------------------------
# High Availability Configuration
#------------------------------------------------------------------------------

variable "automatic_failover" {
  description = "Enable automatic failover for Multi-AZ"
  type        = bool
  default     = true
}

#------------------------------------------------------------------------------
# Maintenance Configuration
#------------------------------------------------------------------------------

variable "maintenance_window" {
  description = "Weekly time range for maintenance (UTC)"
  type        = string
  default     = "sun:05:00-sun:06:00"

  validation {
    condition     = can(regex("^[a-z]{3}:[0-9]{2}:[0-9]{2}-[a-z]{3}:[0-9]{2}:[0-9]{2}$", var.maintenance_window))
    error_message = "maintenance_window must be in format 'ddd:hh:mm-ddd:hh:mm' (e.g., 'sun:05:00-sun:06:00')"
  }
}

variable "snapshot_window" {
  description = "Daily time range for automated snapshots (UTC)"
  type        = string
  default     = "03:00-04:00"

  validation {
    condition     = can(regex("^[0-9]{2}:[0-9]{2}-[0-9]{2}:[0-9]{2}$", var.snapshot_window))
    error_message = "snapshot_window must be in format 'hh:mm-hh:mm' (e.g., '03:00-04:00')"
  }
}

variable "snapshot_retention_limit" {
  description = "Number of days to retain automatic snapshots (0 to disable)"
  type        = number
  default     = 7

  validation {
    condition     = var.snapshot_retention_limit >= 0 && var.snapshot_retention_limit <= 35
    error_message = "snapshot_retention_limit must be between 0 and 35"
  }
}

variable "auto_minor_version_upgrade" {
  description = "Enable automatic minor version upgrades during maintenance window"
  type        = bool
  default     = true
}

variable "apply_immediately" {
  description = "Apply changes immediately instead of during maintenance window"
  type        = bool
  default     = false
}

#------------------------------------------------------------------------------
# Notification Configuration
#------------------------------------------------------------------------------

variable "notification_topic_arn" {
  description = "ARN of SNS topic for ElastiCache notifications"
  type        = string
  default     = null

  validation {
    condition     = var.notification_topic_arn == null || can(regex("^arn:aws:sns:", var.notification_topic_arn))
    error_message = "notification_topic_arn must be a valid SNS topic ARN"
  }
}

#------------------------------------------------------------------------------
# Logging Configuration
#------------------------------------------------------------------------------

variable "slow_log_destination" {
  description = "Destination for slow log delivery (CloudWatch log group name or Kinesis Data Firehose stream name)"
  type        = string
  default     = null
}

variable "slow_log_destination_type" {
  description = "Type of slow log destination (cloudwatch-logs or kinesis-firehose)"
  type        = string
  default     = "cloudwatch-logs"

  validation {
    condition     = contains(["cloudwatch-logs", "kinesis-firehose"], var.slow_log_destination_type)
    error_message = "slow_log_destination_type must be 'cloudwatch-logs' or 'kinesis-firehose'"
  }
}

variable "slow_log_format" {
  description = "Format for slow logs (text or json)"
  type        = string
  default     = "json"

  validation {
    condition     = contains(["text", "json"], var.slow_log_format)
    error_message = "slow_log_format must be 'text' or 'json'"
  }
}

variable "engine_log_destination" {
  description = "Destination for engine log delivery"
  type        = string
  default     = null
}

variable "engine_log_destination_type" {
  description = "Type of engine log destination (cloudwatch-logs or kinesis-firehose)"
  type        = string
  default     = "cloudwatch-logs"

  validation {
    condition     = contains(["cloudwatch-logs", "kinesis-firehose"], var.engine_log_destination_type)
    error_message = "engine_log_destination_type must be 'cloudwatch-logs' or 'kinesis-firehose'"
  }
}

variable "engine_log_format" {
  description = "Format for engine logs (text or json)"
  type        = string
  default     = "json"

  validation {
    condition     = contains(["text", "json"], var.engine_log_format)
    error_message = "engine_log_format must be 'text' or 'json'"
  }
}

#------------------------------------------------------------------------------
# CloudWatch Alarms Configuration
#------------------------------------------------------------------------------

variable "create_cloudwatch_alarms" {
  description = "Create CloudWatch alarms for Redis cluster monitoring"
  type        = bool
  default     = true
}

variable "cpu_alarm_threshold" {
  description = "CPU utilization threshold for alarm (%)"
  type        = number
  default     = 75

  validation {
    condition     = var.cpu_alarm_threshold > 0 && var.cpu_alarm_threshold <= 100
    error_message = "cpu_alarm_threshold must be between 1 and 100"
  }
}

variable "memory_alarm_threshold" {
  description = "Memory utilization threshold for alarm (%)"
  type        = number
  default     = 75

  validation {
    condition     = var.memory_alarm_threshold > 0 && var.memory_alarm_threshold <= 100
    error_message = "memory_alarm_threshold must be between 1 and 100"
  }
}

variable "connections_alarm_threshold" {
  description = "Connection count threshold for alarm"
  type        = number
  default     = 5000

  validation {
    condition     = var.connections_alarm_threshold > 0
    error_message = "connections_alarm_threshold must be greater than 0"
  }
}

variable "evictions_alarm_threshold" {
  description = "Evictions count threshold for alarm"
  type        = number
  default     = 100

  validation {
    condition     = var.evictions_alarm_threshold >= 0
    error_message = "evictions_alarm_threshold must be 0 or greater"
  }
}

variable "replication_lag_alarm_threshold" {
  description = "Replication lag threshold for alarm (seconds)"
  type        = number
  default     = 1

  validation {
    condition     = var.replication_lag_alarm_threshold > 0
    error_message = "replication_lag_alarm_threshold must be greater than 0"
  }
}

variable "alarm_actions" {
  description = "List of ARNs to notify when alarm transitions to ALARM state"
  type        = list(string)
  default     = []
}

variable "ok_actions" {
  description = "List of ARNs to notify when alarm transitions to OK state"
  type        = list(string)
  default     = []
}

#------------------------------------------------------------------------------
# Tags
#------------------------------------------------------------------------------

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}
