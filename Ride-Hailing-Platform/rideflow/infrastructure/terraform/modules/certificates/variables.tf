# ===========================================
# RideFlow Certificates Module Variables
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
  description = "Primary domain name (e.g., rideflow.io). Wildcard SAN is added automatically."
  type        = string
}

variable "additional_sans" {
  description = "Additional Subject Alternative Names for the CloudFront certificate"
  type        = list(string)
  default     = []
}

variable "alb_additional_sans" {
  description = "Additional Subject Alternative Names for the ALB certificate"
  type        = list(string)
  default     = []
}

# ===========================================
# ALB CERTIFICATE
# ===========================================

variable "create_alb_certificate" {
  description = "Whether to create a separate regional certificate for the ALB"
  type        = bool
  default     = true
}

# ===========================================
# DNS VALIDATION
# ===========================================

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for DNS validation. If empty, validation records are not created (use domain_validation_options output to create them externally)."
  type        = string
  default     = ""
}

variable "validation_timeout" {
  description = "Timeout for ACM certificate validation"
  type        = string
  default     = "45m"
}

# ===========================================
# CERTIFICATE OPTIONS
# ===========================================

variable "enable_ct_logging" {
  description = "Enable Certificate Transparency logging"
  type        = bool
  default     = true
}
