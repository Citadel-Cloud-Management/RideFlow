################################################################################
# SNS Topics Module - Variables
################################################################################

variable "name_prefix" {
  description = "Prefix for SNS topic names and related resources"
  type        = string

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9-]*$", var.name_prefix))
    error_message = "Name prefix must start with a letter and contain only alphanumeric characters and hyphens."
  }
}

variable "kms_key_arn" {
  description = "ARN of the KMS key for SNS topic encryption. If not provided, AWS managed key will be used."
  type        = string
  default     = null
}

variable "topics" {
  description = "List of SNS topic names to create"
  type        = list(string)
  default = [
    "content-published",
    "campaign-completed",
    "seo-report-ready",
    "analytics-aggregated",
    "user-actions",
    "system-alerts"
  ]

  validation {
    condition     = length(var.topics) > 0
    error_message = "At least one topic must be specified."
  }

  validation {
    condition     = alltrue([for t in var.topics : can(regex("^[a-zA-Z][a-zA-Z0-9-]*$", t))])
    error_message = "Topic names must start with a letter and contain only alphanumeric characters and hyphens."
  }
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

################################################################################
# Delivery Status Logging Variables
################################################################################

variable "enable_delivery_logging" {
  description = "Enable delivery status logging to CloudWatch Logs"
  type        = bool
  default     = true
}

variable "success_feedback_sample_rate" {
  description = "Percentage of successful messages to sample for delivery status logging (0-100)"
  type        = number
  default     = 100

  validation {
    condition     = var.success_feedback_sample_rate >= 0 && var.success_feedback_sample_rate <= 100
    error_message = "Success feedback sample rate must be between 0 and 100."
  }
}

variable "log_retention_days" {
  description = "Number of days to retain delivery status logs"
  type        = number
  default     = 30

  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288, 3653], var.log_retention_days)
    error_message = "Log retention days must be a valid CloudWatch Logs retention value."
  }
}

################################################################################
# Access Policy Variables
################################################################################

variable "allowed_aws_services" {
  description = "List of AWS service principals allowed to publish to topics (e.g., 'events.amazonaws.com', 's3.amazonaws.com')"
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for s in var.allowed_aws_services : can(regex("\\.amazonaws\\.com$", s))])
    error_message = "AWS service principals must end with '.amazonaws.com'."
  }
}

variable "allowed_publish_principals" {
  description = "List of IAM principal ARNs allowed to publish to topics"
  type        = list(string)
  default     = []
}

variable "allowed_subscribe_principals" {
  description = "List of IAM principal ARNs allowed to subscribe to topics"
  type        = list(string)
  default     = []
}
