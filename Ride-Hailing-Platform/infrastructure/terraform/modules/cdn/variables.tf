# ===========================================
# CDN Module Variables (AWS CloudFront)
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

variable "alb_dns_name" {
  description = "DNS name of the ALB for API origin"
  type        = string
  default     = ""
}

variable "acm_certificate_arn" {
  description = "ARN of ACM certificate for custom domain"
  type        = string
  default     = ""
}

variable "waf_web_acl_arn" {
  description = "ARN of WAF Web ACL to associate"
  type        = string
  default     = null
}

variable "domain_names" {
  description = "Custom domain names for CloudFront"
  type        = list(string)
  default     = []
}
