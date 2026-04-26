# ===========================================
# Container Registry Module Variables (AWS ECR)
# Per-service ECR repositories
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

variable "repository_prefix" {
  description = "Prefix for ECR repository names (e.g., 'rideflow')"
  type        = string
  default     = "rideflow"
}

variable "service_names" {
  description = "List of service names for per-service ECR repositories"
  type        = list(string)
  default = [
    # Core Platform Services
    "api-gateway",
    "user-service",
    "ride-service",
    "driver-service",
    "payment-service",
    "notification-service",
    "matching-service",
    "pricing-service",
    "location-service",
    "analytics-service",
    "admin-service",
    "ai-service",
    "gamification-service",
    "support-service",
    "safety-service",
    "surge-service",
    "ratings-service",
    "fleet-service",
    "promo-service",
    "subscription-service",
    "scheduling-service",
    "vehicle-service"
  ]
}

variable "create_legacy_repo" {
  description = "Create legacy single repository for backward compatibility"
  type        = bool
  default     = false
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
