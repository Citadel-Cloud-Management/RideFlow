###############################################################################
# CloudFront CDN Module - Variables
# RideFlow Marketing Platform
###############################################################################

###############################################################################
# Required Variables
###############################################################################

variable "name_prefix" {
  description = "Prefix for resource names"
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+$", var.name_prefix))
    error_message = "Name prefix must contain only lowercase letters, numbers, and hyphens."
  }
}

variable "content_bucket_arn" {
  description = "ARN of the S3 bucket for marketing content"
  type        = string

  validation {
    condition     = can(regex("^arn:aws:s3:::", var.content_bucket_arn))
    error_message = "Content bucket ARN must be a valid S3 bucket ARN."
  }
}

variable "content_bucket_domain" {
  description = "Regional domain name of the content S3 bucket (e.g., bucket-name.s3.us-east-1.amazonaws.com)"
  type        = string

  validation {
    condition     = can(regex("\\.s3\\.[a-z0-9-]+\\.amazonaws\\.com$", var.content_bucket_domain))
    error_message = "Content bucket domain must be a valid S3 regional domain name."
  }
}

variable "assets_bucket_arn" {
  description = "ARN of the S3 bucket for static assets"
  type        = string

  validation {
    condition     = can(regex("^arn:aws:s3:::", var.assets_bucket_arn))
    error_message = "Assets bucket ARN must be a valid S3 bucket ARN."
  }
}

variable "assets_bucket_domain" {
  description = "Regional domain name of the assets S3 bucket (e.g., bucket-name.s3.us-east-1.amazonaws.com)"
  type        = string

  validation {
    condition     = can(regex("\\.s3\\.[a-z0-9-]+\\.amazonaws\\.com$", var.assets_bucket_domain))
    error_message = "Assets bucket domain must be a valid S3 regional domain name."
  }
}

###############################################################################
# Optional Variables - Origins
###############################################################################

variable "api_gateway_domain" {
  description = "Domain name of the API Gateway (e.g., abc123.execute-api.us-east-1.amazonaws.com)"
  type        = string
  default     = ""
}

###############################################################################
# Optional Variables - SSL/TLS
###############################################################################

variable "acm_certificate_arn" {
  description = "ARN of the ACM certificate in us-east-1 for CloudFront. Leave empty to use CloudFront default certificate."
  type        = string
  default     = ""
}

variable "domain_aliases" {
  description = "List of domain aliases (CNAMEs) for the CloudFront distribution"
  type        = list(string)
  default     = []
}

###############################################################################
# Optional Variables - WAF
###############################################################################

variable "web_acl_arn" {
  description = "ARN of the WAF Web ACL to associate with CloudFront"
  type        = string
  default     = null
}

###############################################################################
# Optional Variables - Price and Performance
###############################################################################

variable "price_class" {
  description = "CloudFront price class (PriceClass_All, PriceClass_200, PriceClass_100)"
  type        = string
  default     = "PriceClass_100"

  validation {
    condition     = contains(["PriceClass_All", "PriceClass_200", "PriceClass_100"], var.price_class)
    error_message = "Price class must be one of: PriceClass_All, PriceClass_200, PriceClass_100."
  }
}

variable "enable_origin_shield" {
  description = "Enable CloudFront Origin Shield for better cache hit ratio"
  type        = bool
  default     = true
}

variable "origin_shield_region" {
  description = "AWS region for Origin Shield. Leave empty to use the current region."
  type        = string
  default     = ""
}

###############################################################################
# Optional Variables - Caching
###############################################################################

variable "default_root_object" {
  description = "Default root object for the distribution"
  type        = string
  default     = "index.html"
}

###############################################################################
# Optional Variables - Security Headers
###############################################################################

variable "content_security_policy" {
  description = "Content Security Policy header value"
  type        = string
  default     = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https:; frame-ancestors 'none';"
}

variable "cors_allowed_origins" {
  description = "List of allowed origins for CORS"
  type        = list(string)
  default     = ["*"]
}

###############################################################################
# Optional Variables - Geographic Restrictions
###############################################################################

variable "geo_restriction_type" {
  description = "Type of geographic restriction (none, whitelist, blacklist)"
  type        = string
  default     = "none"

  validation {
    condition     = contains(["none", "whitelist", "blacklist"], var.geo_restriction_type)
    error_message = "Geo restriction type must be one of: none, whitelist, blacklist."
  }
}

variable "geo_restriction_locations" {
  description = "List of ISO 3166-1 alpha-2 country codes for geo restriction"
  type        = list(string)
  default     = []
}

###############################################################################
# Optional Variables - Logging
###############################################################################

variable "enable_logging" {
  description = "Enable CloudFront access logging to S3"
  type        = bool
  default     = true
}

variable "log_include_cookies" {
  description = "Include cookies in access logs"
  type        = bool
  default     = false
}

variable "log_prefix" {
  description = "Prefix for log file names in S3"
  type        = string
  default     = "cloudfront/"
}

variable "log_retention_days" {
  description = "Number of days to retain CloudFront logs"
  type        = number
  default     = 365

  validation {
    condition     = var.log_retention_days >= 1 && var.log_retention_days <= 3650
    error_message = "Log retention days must be between 1 and 3650."
  }
}

###############################################################################
# Optional Variables - Custom Error Pages
###############################################################################

variable "error_page_400" {
  description = "Path to custom 400 error page"
  type        = string
  default     = "/errors/400.html"
}

variable "error_page_403" {
  description = "Path to custom 403 error page"
  type        = string
  default     = "/errors/403.html"
}

variable "error_page_404" {
  description = "Path to custom 404 error page"
  type        = string
  default     = "/errors/404.html"
}

variable "error_page_500" {
  description = "Path to custom 500 error page"
  type        = string
  default     = "/errors/500.html"
}

variable "error_page_502" {
  description = "Path to custom 502 error page"
  type        = string
  default     = "/errors/502.html"
}

variable "error_page_503" {
  description = "Path to custom 503 error page"
  type        = string
  default     = "/errors/503.html"
}

variable "error_page_504" {
  description = "Path to custom 504 error page"
  type        = string
  default     = "/errors/504.html"
}

###############################################################################
# Optional Variables - CloudFront Functions
###############################################################################

variable "viewer_request_function_arn" {
  description = "ARN of CloudFront function for viewer request events"
  type        = string
  default     = ""
}

variable "viewer_response_function_arn" {
  description = "ARN of CloudFront function for viewer response events"
  type        = string
  default     = ""
}

variable "enable_url_rewrite_function" {
  description = "Enable built-in URL rewrite function for SPA routing"
  type        = bool
  default     = false
}

###############################################################################
# Optional Variables - Monitoring
###############################################################################

variable "enable_monitoring" {
  description = "Enable CloudWatch alarms for monitoring"
  type        = bool
  default     = true
}

variable "alarm_4xx_threshold" {
  description = "Threshold percentage for 4xx error rate alarm"
  type        = number
  default     = 5

  validation {
    condition     = var.alarm_4xx_threshold >= 0 && var.alarm_4xx_threshold <= 100
    error_message = "Alarm threshold must be between 0 and 100."
  }
}

variable "alarm_5xx_threshold" {
  description = "Threshold percentage for 5xx error rate alarm"
  type        = number
  default     = 1

  validation {
    condition     = var.alarm_5xx_threshold >= 0 && var.alarm_5xx_threshold <= 100
    error_message = "Alarm threshold must be between 0 and 100."
  }
}

variable "alarm_latency_threshold" {
  description = "Threshold in milliseconds for origin latency alarm"
  type        = number
  default     = 1000

  validation {
    condition     = var.alarm_latency_threshold >= 0
    error_message = "Latency threshold must be a positive number."
  }
}

variable "alarm_actions" {
  description = "List of ARNs to notify when alarms trigger (e.g., SNS topics)"
  type        = list(string)
  default     = []
}

###############################################################################
# Optional Variables - Tags
###############################################################################

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}
