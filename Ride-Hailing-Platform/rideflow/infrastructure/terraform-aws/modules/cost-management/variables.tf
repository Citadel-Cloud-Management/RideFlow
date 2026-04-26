# ===========================================
# Cost Management Module Variables
# ===========================================

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "resource_prefix" {
  description = "Prefix for resource names"
  type        = string
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
  default     = {}
}

variable "monthly_budget_amount" {
  description = "Monthly budget amount in USD"
  type        = number
  default     = 5000
}

variable "budget_alert_threshold" {
  description = "Budget alert threshold percentage"
  type        = number
  default     = 80
}

variable "budget_notification_emails" {
  description = "Email addresses for budget notifications"
  type        = list(string)
  default     = []
}

variable "budget_sns_topic_arns" {
  description = "SNS topic ARNs for budget notifications"
  type        = list(string)
  default     = []
}

variable "enable_anomaly_detection" {
  description = "Enable cost anomaly detection"
  type        = bool
  default     = true
}

variable "anomaly_threshold_amount" {
  description = "Cost anomaly threshold amount in USD"
  type        = number
  default     = 100
}

variable "finops_notification_email" {
  description = "FinOps team email for cost anomaly alerts"
  type        = string
  default     = ""
}

variable "anomaly_sns_topic_arn" {
  description = "SNS topic ARN for anomaly alerts"
  type        = string
  default     = ""
}

variable "enable_cost_reporting" {
  description = "Enable weekly cost reporting Lambda"
  type        = bool
  default     = true
}

variable "enable_auto_shutdown" {
  description = "Enable auto-shutdown for non-prod resources"
  type        = bool
  default     = false
}
