# ===========================================
# Service IRSA Module Variables
# Per-service IAM Roles for Service Accounts
# ===========================================

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "resource_prefix" {
  description = "Prefix for all resource names"
  type        = string
  default     = "rideflow"
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# ---------------------------------------------
# EKS / OIDC
# ---------------------------------------------

variable "eks_oidc_provider_arn" {
  description = "ARN of the EKS OIDC identity provider"
  type        = string
}

variable "eks_oidc_provider" {
  description = "EKS OIDC provider URL without https:// prefix"
  type        = string
}

variable "namespace" {
  description = "Kubernetes namespace for service accounts"
  type        = string
  default     = "rideflow"
}

# ---------------------------------------------
# S3 Buckets
# ---------------------------------------------

variable "avatars_bucket_name" {
  description = "S3 bucket name for user avatar storage"
  type        = string
  default     = ""
}

variable "analytics_bucket_name" {
  description = "S3 bucket name for analytics data"
  type        = string
  default     = ""
}

variable "ai_models_bucket_name" {
  description = "S3 bucket name for AI/ML models and data"
  type        = string
  default     = ""
}

variable "marketing_assets_bucket_name" {
  description = "S3 bucket name for marketing campaign assets"
  type        = string
  default     = ""
}

variable "admin_reports_bucket_name" {
  description = "S3 bucket name for admin reports and exports"
  type        = string
  default     = ""
}

# ---------------------------------------------
# SES
# ---------------------------------------------

variable "ses_identity_arn" {
  description = "ARN of the SES verified domain or email identity"
  type        = string
  default     = ""
}

# ---------------------------------------------
# SNS
# ---------------------------------------------

variable "notification_topic_arns" {
  description = "List of SNS topic ARNs the notification service can publish to"
  type        = list(string)
  default     = []
}

variable "marketing_topic_arns" {
  description = "List of SNS topic ARNs the marketing service can publish to"
  type        = list(string)
  default     = []
}

# ---------------------------------------------
# SQS
# ---------------------------------------------

variable "ride_queue_arns" {
  description = "List of SQS queue ARNs for the ride service"
  type        = list(string)
  default     = []
}

variable "payment_queue_arns" {
  description = "List of SQS queue ARNs for the payment service"
  type        = list(string)
  default     = []
}

variable "billing_queue_arns" {
  description = "List of SQS queue ARNs for the billing service"
  type        = list(string)
  default     = []
}

variable "fraud_queue_arns" {
  description = "List of SQS queue ARNs for the fraud service"
  type        = list(string)
  default     = []
}

# ---------------------------------------------
# Kinesis
# ---------------------------------------------

variable "driver_location_stream_arn" {
  description = "ARN of the Kinesis stream for driver location data"
  type        = string
  default     = ""
}

variable "analytics_stream_arn" {
  description = "ARN of the Kinesis stream for analytics events"
  type        = string
  default     = ""
}

# ---------------------------------------------
# OpenSearch
# ---------------------------------------------

variable "opensearch_domain_arn" {
  description = "ARN of the OpenSearch domain for analytics"
  type        = string
  default     = ""
}

# ---------------------------------------------
# Cognito
# ---------------------------------------------

variable "cognito_user_pool_arn" {
  description = "ARN of the Cognito user pool (optional)"
  type        = string
  default     = ""
}

# ---------------------------------------------
# KMS
# ---------------------------------------------

variable "kms_key_arn" {
  description = "ARN of the KMS key for encryption/decryption"
  type        = string
  default     = ""
}
