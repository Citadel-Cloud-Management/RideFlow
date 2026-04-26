# ===========================================
# RideFlow SQS Module Variables
# ===========================================

variable "resource_prefix" {
  description = "Prefix for resource naming"
  type        = string
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

variable "kms_key_arn" {
  description = "KMS key ARN for SQS encryption. If empty, uses AWS managed encryption"
  type        = string
  default     = ""
}

# ===========================================
# QUEUE CONFIGURATION
# ===========================================

variable "message_retention_seconds" {
  description = "Number of seconds SQS retains a message (1 minute to 14 days)"
  type        = number
  default     = 86400  # 1 day
}

variable "receive_wait_time_seconds" {
  description = "Wait time for long polling (0-20 seconds)"
  type        = number
  default     = 10
}

variable "visibility_timeout_seconds" {
  description = "Visibility timeout for messages (0-43200 seconds)"
  type        = number
  default     = 30
}

variable "max_receive_count" {
  description = "Maximum number of receives before sending to DLQ"
  type        = number
  default     = 3
}

variable "dlq_retention_seconds" {
  description = "Number of seconds to retain messages in DLQ"
  type        = number
  default     = 1209600  # 14 days
}

# ===========================================
# MONITORING
# ===========================================

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for CloudWatch alarm notifications"
  type        = string
  default     = ""
}
