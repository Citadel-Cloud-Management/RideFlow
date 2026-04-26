################################################################################
# API Gateway Module Variables
# Marketing SaaS Platform
################################################################################

#------------------------------------------------------------------------------
# Required Variables
#------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources"
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]*$", var.name_prefix))
    error_message = "Name prefix must start with a letter and contain only lowercase letters, numbers, and hyphens."
  }
}

variable "vpc_id" {
  description = "VPC ID where the API Gateway VPC Link will be created"
  type        = string

  validation {
    condition     = can(regex("^vpc-[a-z0-9]+$", var.vpc_id))
    error_message = "VPC ID must be a valid VPC identifier (vpc-xxxxxxxx)."
  }
}

variable "vpc_link_subnets" {
  description = "List of subnet IDs for the VPC Link (should be private subnets)"
  type        = list(string)

  validation {
    condition     = length(var.vpc_link_subnets) >= 2
    error_message = "At least 2 subnets must be provided for high availability."
  }
}

variable "eks_cluster_endpoint" {
  description = "EKS cluster endpoint URL for backend integration"
  type        = string

  validation {
    condition     = can(regex("^https?://", var.eks_cluster_endpoint))
    error_message = "EKS cluster endpoint must be a valid HTTP/HTTPS URL."
  }
}

#------------------------------------------------------------------------------
# API Categories
#------------------------------------------------------------------------------

variable "api_categories" {
  description = "List of API service categories for the marketing platform"
  type        = list(string)
  default = [
    "seo",
    "content",
    "growth",
    "email",
    "social",
    "analytics",
    "personalization",
    "reputation",
    "localization",
    "commerce",
    "ai-content"
  ]

  validation {
    condition     = length(var.api_categories) > 0
    error_message = "At least one API category must be specified."
  }
}

#------------------------------------------------------------------------------
# Throttling Configuration
#------------------------------------------------------------------------------

variable "throttle_rate_limit" {
  description = "Rate limit for API requests (requests per second)"
  type        = number
  default     = 1000

  validation {
    condition     = var.throttle_rate_limit >= 1 && var.throttle_rate_limit <= 10000
    error_message = "Throttle rate limit must be between 1 and 10000."
  }
}

variable "throttle_burst_limit" {
  description = "Burst limit for API requests"
  type        = number
  default     = 2000

  validation {
    condition     = var.throttle_burst_limit >= 1 && var.throttle_burst_limit <= 10000
    error_message = "Throttle burst limit must be between 1 and 10000."
  }
}

#------------------------------------------------------------------------------
# Logging Configuration
#------------------------------------------------------------------------------

variable "enable_access_logging" {
  description = "Enable CloudWatch access logging for API Gateway"
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Number of days to retain API Gateway access logs"
  type        = number
  default     = 30

  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1827, 3653], var.log_retention_days)
    error_message = "Log retention days must be a valid CloudWatch Logs retention period."
  }
}

#------------------------------------------------------------------------------
# CORS Configuration
#------------------------------------------------------------------------------

variable "cors_allow_credentials" {
  description = "Whether to allow credentials in CORS requests"
  type        = bool
  default     = true
}

variable "cors_allow_headers" {
  description = "Allowed headers for CORS requests"
  type        = list(string)
  default = [
    "Authorization",
    "Content-Type",
    "X-Amz-Date",
    "X-Amz-Security-Token",
    "X-Api-Key",
    "X-Request-Id",
    "X-Correlation-Id"
  ]
}

variable "cors_allow_methods" {
  description = "Allowed HTTP methods for CORS requests"
  type        = list(string)
  default     = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]
}

variable "cors_allow_origins" {
  description = "Allowed origins for CORS requests"
  type        = list(string)
  default     = ["*"]
}

variable "cors_expose_headers" {
  description = "Headers exposed in CORS responses"
  type        = list(string)
  default = [
    "X-Request-Id",
    "X-Correlation-Id",
    "X-RateLimit-Limit",
    "X-RateLimit-Remaining",
    "X-RateLimit-Reset"
  ]
}

variable "cors_max_age" {
  description = "Maximum age for CORS preflight cache (seconds)"
  type        = number
  default     = 86400
}

#------------------------------------------------------------------------------
# Authorization Configuration
#------------------------------------------------------------------------------

variable "cognito_user_pool_arn" {
  description = "ARN of the Cognito User Pool for JWT authorization"
  type        = string
  default     = null
}

variable "cognito_user_pool_endpoint" {
  description = "Cognito User Pool endpoint URL (issuer)"
  type        = string
  default     = null
}

variable "cognito_app_client_ids" {
  description = "List of Cognito App Client IDs (audience)"
  type        = list(string)
  default     = []
}

variable "require_api_key" {
  description = "Whether API key is required for routes"
  type        = bool
  default     = false
}

#------------------------------------------------------------------------------
# Custom Domain Configuration
#------------------------------------------------------------------------------

variable "custom_domain_name" {
  description = "Custom domain name for the API Gateway"
  type        = string
  default     = null
}

variable "certificate_arn" {
  description = "ACM certificate ARN for the custom domain"
  type        = string
  default     = null
}

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for DNS record creation"
  type        = string
  default     = null
}

variable "mtls_truststore_uri" {
  description = "S3 URI for mTLS truststore"
  type        = string
  default     = null
}

variable "mtls_truststore_version" {
  description = "Version of the mTLS truststore"
  type        = string
  default     = null
}

#------------------------------------------------------------------------------
# Integration Configuration
#------------------------------------------------------------------------------

variable "integration_timeout_ms" {
  description = "Integration timeout in milliseconds"
  type        = number
  default     = 30000

  validation {
    condition     = var.integration_timeout_ms >= 50 && var.integration_timeout_ms <= 30000
    error_message = "Integration timeout must be between 50 and 30000 milliseconds."
  }
}

#------------------------------------------------------------------------------
# WAF Configuration
#------------------------------------------------------------------------------

variable "waf_web_acl_arn" {
  description = "ARN of WAFv2 Web ACL to associate with the API Gateway"
  type        = string
  default     = null
}

#------------------------------------------------------------------------------
# Tags
#------------------------------------------------------------------------------

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}
