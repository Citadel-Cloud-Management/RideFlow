# ===========================================
# RideFlow SNS Module Variables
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

variable "kms_key_id" {
  description = "KMS key ID for SNS encryption. If empty, uses AWS managed key"
  type        = string
  default     = ""
}

# ===========================================
# SQS SUBSCRIPTION ENDPOINTS
# ===========================================

variable "ride_events_sqs_arn" {
  description = "SQS queue ARN for ride events subscription"
  type        = string
  default     = ""
}

variable "driver_events_sqs_arn" {
  description = "SQS queue ARN for driver events subscription"
  type        = string
  default     = ""
}

variable "payment_events_sqs_arn" {
  description = "SQS queue ARN for payment events subscription"
  type        = string
  default     = ""
}

# ===========================================
# ALERT ENDPOINTS
# ===========================================

variable "alert_email_endpoints" {
  description = "List of email addresses for alert notifications"
  type        = list(string)
  default     = []
}

variable "alert_sms_endpoints" {
  description = "List of phone numbers for SMS alert notifications (E.164 format)"
  type        = list(string)
  default     = []
}

# ===========================================
# SMS CONFIGURATION
# ===========================================

variable "enable_sms_notifications" {
  description = "Enable SMS notification features"
  type        = bool
  default     = false
}

variable "sms_sender_id" {
  description = "Sender ID for SMS messages"
  type        = string
  default     = "RideFlow"
}

variable "sms_monthly_spend_limit" {
  description = "Monthly SMS spend limit in USD"
  type        = number
  default     = 100
}

variable "sms_usage_report_bucket" {
  description = "S3 bucket for SMS usage reports"
  type        = string
  default     = ""
}

# ===========================================
# MOBILE PUSH CONFIGURATION
# ===========================================

variable "enable_mobile_push" {
  description = "Enable mobile push notification features"
  type        = bool
  default     = false
}

variable "apns_platform_credential" {
  description = "APNS platform credential (private key)"
  type        = string
  default     = ""
  sensitive   = true
}

variable "apns_platform_principal" {
  description = "APNS platform principal (certificate)"
  type        = string
  default     = ""
  sensitive   = true
}

variable "fcm_platform_credential" {
  description = "FCM/GCM platform credential (API key)"
  type        = string
  default     = ""
  sensitive   = true
}
