# ===========================================
# RideFlow DNS Module Variables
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

variable "create_hosted_zone" {
  description = "Whether to create a new Route53 hosted zone. Set false to use an existing zone."
  type        = bool
  default     = true
}

variable "hosted_zone_id" {
  description = "Existing hosted zone ID. Required when create_hosted_zone is false."
  type        = string
  default     = ""
}

# ===========================================
# CLOUDFRONT TARGETS
# ===========================================

variable "cloudfront_domain_name" {
  description = "CloudFront distribution domain name for frontend routing"
  type        = string
  default     = ""
}

variable "cloudfront_hosted_zone_id" {
  description = "CloudFront distribution hosted zone ID (always Z2FDTNDATAQYW2 for CloudFront)"
  type        = string
  default     = "Z2FDTNDATAQYW2"
}

# ===========================================
# ALB TARGETS
# ===========================================

variable "alb_dns_name" {
  description = "ALB DNS name for api subdomain routing"
  type        = string
  default     = ""
}

variable "alb_zone_id" {
  description = "ALB hosted zone ID for alias record"
  type        = string
  default     = ""
}

# ===========================================
# FAILOVER (DR)
# ===========================================

variable "enable_failover" {
  description = "Enable failover routing with health checks for API"
  type        = bool
  default     = false
}

variable "dr_alb_dns_name" {
  description = "DR region ALB DNS name for failover"
  type        = string
  default     = ""
}

variable "dr_alb_zone_id" {
  description = "DR region ALB hosted zone ID"
  type        = string
  default     = ""
}

# ===========================================
# LATENCY-BASED ROUTING (multi-region)
# ===========================================

variable "enable_latency_routing" {
  description = "Enable latency-based routing for multi-region deployment"
  type        = bool
  default     = false
}

variable "regional_alb_endpoints" {
  description = "Map of region to ALB endpoint for latency-based routing"
  type = map(object({
    dns_name = string
    zone_id  = string
  }))
  default = {}
}

# ===========================================
# HEALTH CHECKS
# ===========================================

variable "health_check_path" {
  description = "Path for API health check"
  type        = string
  default     = "/health"
}

variable "health_check_failure_threshold" {
  description = "Number of consecutive failures before marking unhealthy"
  type        = number
  default     = 3
}

variable "health_check_interval" {
  description = "Health check interval in seconds (10 or 30)"
  type        = number
  default     = 30

  validation {
    condition     = contains([10, 30], var.health_check_interval)
    error_message = "Health check interval must be 10 or 30 seconds."
  }
}

variable "health_check_regions" {
  description = "AWS regions from which health checks are performed"
  type        = list(string)
  default     = ["us-east-1", "eu-west-1", "ap-southeast-1"]
}

# ===========================================
# ACM VALIDATION
# ===========================================

variable "acm_domain_validation_options" {
  description = "ACM certificate domain validation options for DNS record creation"
  type = map(object({
    resource_record_name  = string
    resource_record_type  = string
    resource_record_value = string
  }))
  default = {}
}

# ===========================================
# ADDITIONAL RECORDS
# ===========================================

variable "additional_cname_records" {
  description = "Map of additional CNAME records (key = name, value = {value, ttl})"
  type = map(object({
    value = string
    ttl   = number
  }))
  default = {}
}

variable "mx_records" {
  description = "MX records for email delivery"
  type        = list(string)
  default     = []
}

variable "txt_records" {
  description = "TXT records (SPF, DKIM verification, etc.)"
  type        = list(string)
  default     = []
}

# ===========================================
# MONITORING
# ===========================================

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for health check alarm notifications"
  type        = string
  default     = ""
}
