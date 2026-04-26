# ===========================================
# RideFlow WAF Module Variables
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

# ===========================================
# WAF SCOPE
# ===========================================

variable "scope" {
  description = "WAF scope (REGIONAL for ALB/API Gateway, CLOUDFRONT for CloudFront)"
  type        = string
  default     = "REGIONAL"

  validation {
    condition     = contains(["REGIONAL", "CLOUDFRONT"], var.scope)
    error_message = "Scope must be either REGIONAL or CLOUDFRONT."
  }
}

# ===========================================
# RATE LIMITING
# ===========================================

variable "rate_limit" {
  description = "Rate limit (requests per 5-minute period per IP)"
  type        = number
  default     = 2000
}

# ===========================================
# RULE CONFIGURATION
# ===========================================

variable "common_rule_exclusions" {
  description = "List of rule names to exclude from Common Rule Set"
  type        = list(string)
  default     = []
}

variable "enable_bot_control" {
  description = "Enable AWS Bot Control managed rule group"
  type        = bool
  default     = false
}

variable "bot_control_inspection_level" {
  description = "Bot control inspection level (COMMON or TARGETED)"
  type        = string
  default     = "COMMON"

  validation {
    condition     = contains(["COMMON", "TARGETED"], var.bot_control_inspection_level)
    error_message = "Bot control inspection level must be COMMON or TARGETED."
  }
}

# ===========================================
# GEO RESTRICTION
# ===========================================

variable "blocked_countries" {
  description = "List of country codes to block (ISO 3166-1 alpha-2)"
  type        = list(string)
  default     = []
}

# ===========================================
# IP MANAGEMENT
# ===========================================

variable "whitelisted_ips" {
  description = "List of IP addresses/CIDR blocks to whitelist"
  type        = list(string)
  default     = []
}

variable "blacklisted_ips" {
  description = "List of IP addresses/CIDR blocks to blacklist"
  type        = list(string)
  default     = []
}

# ===========================================
# REQUEST CONSTRAINTS
# ===========================================

variable "max_request_body_size" {
  description = "Maximum request body size in bytes"
  type        = number
  default     = 8192  # 8KB
}

# ===========================================
# CUSTOM RULES
# ===========================================

variable "custom_block_patterns" {
  description = "Map of custom patterns to block"
  type = map(object({
    pattern = string
    field   = string  # uri, query, body
  }))
  default = {}
}

# ===========================================
# LOGGING
# ===========================================

variable "enable_logging" {
  description = "Enable WAF logging"
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Number of days to retain WAF logs"
  type        = number
  default     = 30
}

variable "log_filtered_headers" {
  description = "Only log blocked/counted requests"
  type        = bool
  default     = true
}

variable "redacted_fields" {
  description = "List of fields to redact in logs"
  type = list(object({
    type = string
    name = string
  }))
  default = [
    { type = "header", name = "authorization" },
    { type = "header", name = "cookie" }
  ]
}

# ===========================================
# RESOURCE ASSOCIATION
# ===========================================

variable "associated_resources" {
  description = "List of ARNs to associate with the WAF (ALB, API Gateway)"
  type        = list(string)
  default     = []
}

# ===========================================
# MONITORING
# ===========================================

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for CloudWatch alarm notifications"
  type        = string
  default     = ""
}

variable "alarm_blocked_threshold" {
  description = "Threshold for blocked requests alarm"
  type        = number
  default     = 1000
}

variable "alarm_rate_limit_threshold" {
  description = "Threshold for rate limit blocked requests alarm"
  type        = number
  default     = 100
}
