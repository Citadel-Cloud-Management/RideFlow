# ===========================================
# Marketing Platform ECR Registry Variables
# ===========================================

variable "repository_prefix" {
  description = "Prefix for ECR repository names (e.g., 'marketing-platform')"
  type        = string
  default     = "marketing-platform"
}

variable "service_names" {
  description = "List of marketing service names for ECR repositories"
  type        = list(string)
  default = [
    "seo-service",
    "content-service",
    "growth-service",
    "email-service",
    "social-service",
    "analytics-service",
    "personalization-service",
    "reputation-service",
    "localization-service",
    "commerce-service",
    "ai-content-service"
  ]
}

variable "kms_key_arn" {
  description = "KMS key ARN for ECR encryption"
  type        = string
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
  default     = {}
}

variable "image_retention_count" {
  description = "Number of tagged images to retain per repository"
  type        = number
  default     = 30
}

variable "dev_image_retention_count" {
  description = "Number of dev/feature images to retain per repository"
  type        = number
  default     = 10
}

variable "untagged_image_expiry_days" {
  description = "Days after which untagged images expire"
  type        = number
  default     = 7
}
