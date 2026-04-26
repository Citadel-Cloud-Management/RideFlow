# ===========================================
# RideFlow Enhanced CDN Module Variables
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
# DOMAIN CONFIGURATION
# ===========================================

variable "domain_name" {
  description = "Primary domain name (e.g., rideflow.io)"
  type        = string
}

variable "api_domain_name" {
  description = "API domain name (e.g., api.rideflow.io)"
  type        = string
  default     = ""
}

variable "tenant_subdomains" {
  description = "List of tenant subdomain FQDNs (e.g., ['*.rideflow.io', 'admin.rideflow.io'])"
  type        = list(string)
  default     = []
}

variable "additional_frontend_aliases" {
  description = "Additional domain aliases for the frontend distribution"
  type        = list(string)
  default     = []
}

# ===========================================
# TLS / CERTIFICATE
# ===========================================

variable "acm_certificate_arn" {
  description = "ARN of ACM certificate (must be in us-east-1 for CloudFront)"
  type        = string
  default     = ""
}

# ===========================================
# WAF
# ===========================================

variable "waf_web_acl_arn" {
  description = "ARN of WAF Web ACL to associate with distributions"
  type        = string
  default     = ""
}

# ===========================================
# ALB ORIGIN (API distribution)
# ===========================================

variable "create_api_distribution" {
  description = "Whether to create a separate CloudFront distribution for the API"
  type        = bool
  default     = true
}

variable "alb_dns_name" {
  description = "ALB DNS name for API origin"
  type        = string
  default     = ""
}

variable "origin_custom_headers" {
  description = "Custom headers to send to the ALB origin (e.g., shared secret for origin verification)"
  type = list(object({
    name  = string
    value = string
  }))
  default = []
}

# ===========================================
# ENCRYPTION
# ===========================================

variable "enable_kms_encryption" {
  description = "Enable KMS encryption for the S3 bucket"
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "ARN of an existing KMS key. If empty and enable_kms_encryption is true, a new key is created."
  type        = string
  default     = ""
}

# ===========================================
# GEO RESTRICTION
# ===========================================

variable "geo_restriction_type" {
  description = "Geo restriction type (whitelist or blacklist)"
  type        = string
  default     = "blacklist"

  validation {
    condition     = contains(["whitelist", "blacklist", "none"], var.geo_restriction_type)
    error_message = "geo_restriction_type must be whitelist, blacklist, or none."
  }
}

variable "geo_restriction_locations" {
  description = "List of ISO 3166-1 alpha-2 country codes for geo restriction"
  type        = list(string)
  default     = []
}

# ===========================================
# SECURITY HEADERS
# ===========================================

variable "content_security_policy" {
  description = "Content-Security-Policy header value"
  type        = string
  default     = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://*.rideflow.io wss://*.rideflow.io; font-src 'self'; frame-ancestors 'none'"
}

variable "permissions_policy" {
  description = "Permissions-Policy header value"
  type        = string
  default     = "geolocation=(self), camera=(), microphone=(), payment=(self)"
}

# ===========================================
# LOGGING
# ===========================================

variable "enable_access_logging" {
  description = "Enable CloudFront access logging to S3"
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Number of days to retain access logs"
  type        = number
  default     = 90
}

# ===========================================
# MONITORING
# ===========================================

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for CloudWatch alarm notifications"
  type        = string
  default     = ""
}
