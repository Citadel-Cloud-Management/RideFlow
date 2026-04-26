# ===========================================
# Messaging Module Variables (AWS SQS, SNS, Kinesis)
# ===========================================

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

variable "kms_key_arn" {
  description = "KMS key ARN for encryption (deprecated - use create_kms_key instead)"
  type        = string
  default     = ""
}

variable "create_kms_key" {
  description = "Create a customer-managed KMS key for messaging encryption. Recommended for production."
  type        = bool
  default     = true
}

variable "kms_key_deletion_window" {
  description = "Duration in days before the KMS key is deleted after destruction (7-30 days)"
  type        = number
  default     = 30

  validation {
    condition     = var.kms_key_deletion_window >= 7 && var.kms_key_deletion_window <= 30
    error_message = "KMS key deletion window must be between 7 and 30 days."
  }
}

variable "enable_kms_key_rotation" {
  description = "Enable automatic key rotation for the customer-managed KMS key"
  type        = bool
  default     = true
}
