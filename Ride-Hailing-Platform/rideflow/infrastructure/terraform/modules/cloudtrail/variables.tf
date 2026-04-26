# ===========================================
# RideFlow CloudTrail Module - Variables
# ===========================================

# ---------------------------------------------
# Required Variables
# ---------------------------------------------

variable "prefix" {
  description = "Prefix to use for resource names (e.g., rideflow-prod)"
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]*$", var.prefix))
    error_message = "Prefix must start with a letter and contain only lowercase letters, numbers, and hyphens."
  }
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# ---------------------------------------------
# CloudTrail Configuration
# ---------------------------------------------

variable "is_multi_region_trail" {
  description = "Whether the trail is created in all regions"
  type        = bool
  default     = true
}

variable "is_organization_trail" {
  description = "Whether the trail is an organization trail"
  type        = bool
  default     = false
}

variable "organization_id" {
  description = "AWS Organization ID (required if is_organization_trail is true)"
  type        = string
  default     = ""
}

variable "enable_logging" {
  description = "Enable logging for the trail"
  type        = bool
  default     = true
}

variable "s3_key_prefix" {
  description = "S3 key prefix for CloudTrail logs"
  type        = string
  default     = ""
}

# ---------------------------------------------
# Management Events Configuration
# ---------------------------------------------

variable "enable_management_events" {
  description = "Enable logging of management events"
  type        = bool
  default     = true
}

variable "management_events_read_write_type" {
  description = "Type of management events to log (ReadOnly, WriteOnly, All)"
  type        = string
  default     = "All"

  validation {
    condition     = contains(["ReadOnly", "WriteOnly", "All"], var.management_events_read_write_type)
    error_message = "management_events_read_write_type must be one of: ReadOnly, WriteOnly, All."
  }
}

variable "exclude_management_event_sources" {
  description = "List of event sources to exclude from management event logging"
  type        = list(string)
  default     = []
  # Example: ["kms.amazonaws.com", "rdsdata.amazonaws.com"]
}

# ---------------------------------------------
# Data Events Configuration
# ---------------------------------------------

variable "enable_s3_data_events" {
  description = "Enable S3 data event logging"
  type        = bool
  default     = false
}

variable "s3_data_events_read_write_type" {
  description = "Type of S3 data events to log (ReadOnly, WriteOnly, All)"
  type        = string
  default     = "All"

  validation {
    condition     = contains(["ReadOnly", "WriteOnly", "All"], var.s3_data_events_read_write_type)
    error_message = "s3_data_events_read_write_type must be one of: ReadOnly, WriteOnly, All."
  }
}

variable "s3_data_event_buckets" {
  description = "List of S3 bucket ARNs to log data events for (use 'arn:aws:s3' for all buckets)"
  type        = list(string)
  default     = ["arn:aws:s3"]
}

variable "enable_lambda_data_events" {
  description = "Enable Lambda data event logging"
  type        = bool
  default     = false
}

variable "lambda_data_events_read_write_type" {
  description = "Type of Lambda data events to log (ReadOnly, WriteOnly, All)"
  type        = string
  default     = "All"

  validation {
    condition     = contains(["ReadOnly", "WriteOnly", "All"], var.lambda_data_events_read_write_type)
    error_message = "lambda_data_events_read_write_type must be one of: ReadOnly, WriteOnly, All."
  }
}

variable "lambda_data_event_functions" {
  description = "List of Lambda function ARNs to log data events for (use 'arn:aws:lambda' for all functions)"
  type        = list(string)
  default     = ["arn:aws:lambda"]
}

# ---------------------------------------------
# Advanced Event Selectors
# ---------------------------------------------

variable "advanced_event_selectors" {
  description = "Advanced event selectors for fine-grained control over logged events"
  type = list(object({
    name = string
    field_selectors = list(object({
      field           = string
      equals          = optional(list(string))
      not_equals      = optional(list(string))
      starts_with     = optional(list(string))
      not_starts_with = optional(list(string))
      ends_with       = optional(list(string))
      not_ends_with   = optional(list(string))
    }))
  }))
  default = []
}

# ---------------------------------------------
# CloudTrail Insights
# ---------------------------------------------

variable "enable_insights" {
  description = "Enable CloudTrail Insights for anomaly detection"
  type        = bool
  default     = true
}

variable "insight_types" {
  description = "List of insight types to enable"
  type        = list(string)
  default     = ["ApiCallRateInsight", "ApiErrorRateInsight"]

  validation {
    condition     = alltrue([for t in var.insight_types : contains(["ApiCallRateInsight", "ApiErrorRateInsight"], t)])
    error_message = "insight_types must contain only: ApiCallRateInsight, ApiErrorRateInsight."
  }
}

# ---------------------------------------------
# KMS Configuration
# ---------------------------------------------

variable "kms_key_deletion_window" {
  description = "Number of days before KMS key is deleted (7-30)"
  type        = number
  default     = 30

  validation {
    condition     = var.kms_key_deletion_window >= 7 && var.kms_key_deletion_window <= 30
    error_message = "kms_key_deletion_window must be between 7 and 30 days."
  }
}

variable "enable_multi_region_kms" {
  description = "Enable multi-region KMS key for cross-region replication"
  type        = bool
  default     = false
}

variable "log_reader_arns" {
  description = "List of IAM ARNs allowed to decrypt CloudTrail logs"
  type        = list(string)
  default     = []
}

# ---------------------------------------------
# S3 Bucket Configuration
# ---------------------------------------------

variable "log_retention_days" {
  description = "Number of days to retain CloudTrail logs before expiration"
  type        = number
  default     = 2555 # ~7 years for compliance

  validation {
    condition     = var.log_retention_days >= 90
    error_message = "log_retention_days must be at least 90 days for security best practices."
  }
}

variable "noncurrent_version_retention_days" {
  description = "Number of days to retain noncurrent versions"
  type        = number
  default     = 90
}

variable "force_destroy_bucket" {
  description = "Force destroy S3 bucket even if not empty (use with caution)"
  type        = bool
  default     = false
}

variable "enable_access_logging" {
  description = "Enable S3 access logging for the CloudTrail bucket"
  type        = bool
  default     = true
}

# ---------------------------------------------
# CloudWatch Logs Configuration
# ---------------------------------------------

variable "cloudwatch_log_retention_days" {
  description = "Number of days to retain CloudWatch logs"
  type        = number
  default     = 365

  validation {
    condition     = contains([0, 1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288, 3653], var.cloudwatch_log_retention_days)
    error_message = "cloudwatch_log_retention_days must be a valid CloudWatch Logs retention value."
  }
}

# ---------------------------------------------
# Security Alerts Configuration
# ---------------------------------------------

variable "enable_security_alerts" {
  description = "Enable CloudWatch metric filters and alarms for security events"
  type        = bool
  default     = true
}

variable "alarm_actions" {
  description = "List of ARNs to notify when alarms trigger (SNS topic ARNs)"
  type        = list(string)
  default     = []
}

variable "ok_actions" {
  description = "List of ARNs to notify when alarms return to OK state"
  type        = list(string)
  default     = []
}

# Alert thresholds
variable "unauthorized_api_calls_threshold" {
  description = "Threshold for unauthorized API calls alarm"
  type        = number
  default     = 10
}

variable "iam_changes_threshold" {
  description = "Threshold for IAM policy changes alarm"
  type        = number
  default     = 5
}

variable "security_group_changes_threshold" {
  description = "Threshold for security group changes alarm"
  type        = number
  default     = 10
}

variable "nacl_changes_threshold" {
  description = "Threshold for NACL changes alarm"
  type        = number
  default     = 5
}

variable "vpc_changes_threshold" {
  description = "Threshold for VPC changes alarm"
  type        = number
  default     = 3
}

variable "s3_policy_changes_threshold" {
  description = "Threshold for S3 bucket policy changes alarm"
  type        = number
  default     = 5
}
