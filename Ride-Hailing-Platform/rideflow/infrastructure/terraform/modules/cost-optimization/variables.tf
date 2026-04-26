# ===========================================
# Cost Optimization Module Variables
# ===========================================

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
  default     = {}
}

variable "aws_account_id" {
  description = "AWS Account ID for cost monitoring"
  type        = string
}

# ===========================================
# S3 Lifecycle Configuration
# ===========================================

variable "logs_bucket_id" {
  description = "S3 bucket ID for logs"
  type        = string
}

variable "backups_bucket_id" {
  description = "S3 bucket ID for backups (optional)"
  type        = string
  default     = ""
}

# ===========================================
# CloudWatch Configuration
# ===========================================

variable "service_names" {
  description = "List of service names for CloudWatch log groups"
  type        = list(string)
  default = [
    "api-gateway",
    "auth-service",
    "user-service",
    "driver-service",
    "ride-service",
    "payment-service",
    "notification-service",
    "matching-service",
    "pricing-service",
    "ai-service",
    "analytics-service"
  ]
}

variable "lambda_function_names" {
  description = "List of Lambda function names for CloudWatch log groups"
  type        = list(string)
  default     = []
}

# ===========================================
# Cost Alerting Configuration
# ===========================================

variable "cost_alert_sns_topic_arn" {
  description = "SNS topic ARN for cost alerts"
  type        = string
}

variable "cost_anomaly_threshold_percentage" {
  description = "Percentage threshold for cost anomaly alerts"
  type        = string
  default     = "10"
}

variable "monthly_budget_amount" {
  description = "Monthly budget amount in USD"
  type        = string
  default     = "5000"
}

variable "budget_alert_emails" {
  description = "Email addresses for budget alerts"
  type        = list(string)
  default     = []
}

# ===========================================
# Resource Cleanup Configuration
# ===========================================

variable "ecr_image_retention_count" {
  description = "Number of ECR images to retain per repository"
  type        = number
  default     = 10
}

variable "log_retention_days_prod" {
  description = "Log retention in days for production"
  type        = number
  default     = 30
}

variable "log_retention_days_non_prod" {
  description = "Log retention in days for non-production"
  type        = number
  default     = 7
}
