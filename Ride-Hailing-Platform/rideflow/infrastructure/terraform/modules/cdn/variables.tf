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
  description = "ARN of WAF Web ACL to associate. Required for production environments."
  type        = string

  validation {
    condition     = var.waf_web_acl_arn != null && var.waf_web_acl_arn != ""
    error_message = "WAF Web ACL ARN is required for security compliance. A WAF Web ACL must be associated with the CloudFront distribution."
  }
}

variable "enable_kms_encryption" {
  description = "Enable customer-managed KMS encryption for S3 bucket. Recommended for production."
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "ARN of an existing KMS key to use for S3 encryption. If not provided and enable_kms_encryption is true, a new key will be created."
  type        = string
  default     = ""
}

variable "kms_key_deletion_window" {
  description = "Duration in days before the KMS key is deleted after destruction (7-30 days)"
  type        = number
  default     = 30

  validation {
    condition     = var.kms_key_deletion_window >= 7 && var.kms_key_deletion_window <= 30
    error_message = "KMS key deletion window must be between 7 and 30 days."
  }
}

variable "enable_kms_key_rotation" {
  description = "Enable automatic key rotation for the customer-managed KMS key"
  type        = bool
  default     = true
}
