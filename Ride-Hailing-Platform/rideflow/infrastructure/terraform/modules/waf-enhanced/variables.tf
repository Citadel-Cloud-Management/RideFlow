# ===========================================
# RideFlow Enhanced WAF Module Variables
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
  description = "WAF scope: CLOUDFRONT for CloudFront distributions, REGIONAL for ALB/API Gateway"
  type        = string
  default     = "CLOUDFRONT"

  validation {
    condition     = contains(["REGIONAL", "CLOUDFRONT"], var.scope)
    error_message = "Scope must be either REGIONAL or CLOUDFRONT."
  }
}

# ===========================================
# RATE LIMITING
# ===========================================

variable "global_rate_limit" {
  description = "Maximum requests per 5-minute window per IP (global). AWS WAF minimum is 100."
  type        = number
  default     = 2000

  validation {
    condition     = var.global_rate_limit >= 100
    error_message = "AWS WAF rate limit minimum is 100 requests per 5-minute window."
  }
}

variable "auth_rate_limit" {
  description = "Maximum requests per 5-minute window per IP to auth/login endpoints. Maps to ~10 req/min."
  type        = number
  default     = 50

  validation {
    condition     = var.auth_rate_limit >= 100 || var.auth_rate_limit >= 50
    error_message = "Auth rate limit should be at least 50 per 5-minute window."
  }
}

# ===========================================
# MANAGED RULES
# ===========================================

variable "common_rule_exclusions" {
  description = "Rule names to set to COUNT mode in the Common Rule Set (to reduce false positives)"
  type        = list(string)
  default     = []
}

variable "enable_bot_control" {
  description = "Enable AWS Bot Control managed rule group"
  type        = bool
  default     = true
}

variable "bot_control_inspection_level" {
  description = "Bot control inspection level: COMMON (cheaper) or TARGETED (deeper analysis)"
  type        = string
  default     = "TARGETED"

  validation {
    condition     = contains(["COMMON", "TARGETED"], var.bot_control_inspection_level)
    error_message = "Bot control inspection level must be COMMON or TARGETED."
  }
}

variable "bot_control_exclusions" {
  description = "Bot control rule names to set to COUNT mode (e.g., verified bots)"
  type        = list(string)
  default     = []
}

# ===========================================
# GEO-BLOCKING
# ===========================================

variable "blocked_countries" {
  description = "ISO 3166-1 alpha-2 country codes to block (e.g., sanctioned countries)"
  type        = list(string)
  default     = []
}

# ===========================================
# IP MANAGEMENT
# ===========================================

variable "allowlist_ips" {
  description = "IPv4 CIDR blocks to allow (bypass all rules)"
  type        = list(string)
  default     = []
}

variable "blocklist_ips" {
  description = "IPv4 CIDR blocks to block"
  type        = list(string)
  default     = []
}

variable "allowlist_ipv6" {
  description = "IPv6 CIDR blocks to allow (bypass all rules)"
  type        = list(string)
  default     = []
}

# ===========================================
# SUSPICIOUS HEADERS
# ===========================================

variable "suspicious_header_patterns" {
  description = "Regex patterns for suspicious User-Agent headers to block"
  type        = list(string)
  default = [
    "^$",
    "(?:sqlmap|nikto|nessus|dirbuster|gobuster|havij|masscan|nmap)",
    "(?:python-requests|go-http-client|java\\/|wget|curl\\/|libwww)",
    "(?:scrapy|phantomjs|headlesschrome\\/)"
  ]
}

# ===========================================
# SIZE CONSTRAINTS
# ===========================================

variable "max_body_size_bytes" {
  description = "Maximum request body size in bytes (default 10MB)"
  type        = number
  default     = 10485760

  validation {
    condition     = var.max_body_size_bytes > 0 && var.max_body_size_bytes <= 10485760
    error_message = "Max body size must be between 1 byte and 10MB (10485760 bytes)."
  }
}

# ===========================================
# LOGGING
# ===========================================

variable "enable_logging" {
  description = "Enable WAF logging to CloudWatch Logs"
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Number of days to retain WAF logs in CloudWatch"
  type        = number
  default     = 30
}

# ===========================================
# RESOURCE ASSOCIATION (REGIONAL scope only)
# ===========================================

variable "associated_resource_arns" {
  description = "ARNs of REGIONAL resources to associate with WAF (ALB, API Gateway)"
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
  description = "Threshold for total blocked requests alarm (per 5 min)"
  type        = number
  default     = 1000
}

variable "alarm_rate_limit_threshold" {
  description = "Threshold for rate limit blocked requests alarm (per 5 min)"
  type        = number
  default     = 100
}

variable "alarm_auth_brute_force_threshold" {
  description = "Threshold for auth brute force alarm (per 5 min)"
  type        = number
  default     = 50
}
