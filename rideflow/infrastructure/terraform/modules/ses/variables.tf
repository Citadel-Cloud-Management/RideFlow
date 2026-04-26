# ===========================================
# RideFlow SES Module Variables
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
  description = "Domain name for SES identity"
  type        = string
}

variable "route53_zone_id" {
  description = "Route 53 hosted zone ID for DNS record creation. Leave empty to skip DNS records"
  type        = string
  default     = ""
}

variable "enable_domain_verification" {
  description = "Enable automatic domain verification (requires Route 53)"
  type        = bool
  default     = true
}

# ===========================================
# SPF/DMARC CONFIGURATION
# ===========================================

variable "create_spf_record" {
  description = "Create SPF record for the domain"
  type        = bool
  default     = true
}

variable "additional_spf_includes" {
  description = "Additional SPF includes (e.g., 'include:_spf.google.com')"
  type        = string
  default     = ""
}

variable "create_dmarc_record" {
  description = "Create DMARC record for the domain"
  type        = bool
  default     = true
}

variable "dmarc_policy" {
  description = "DMARC policy (none, quarantine, reject)"
  type        = string
  default     = "quarantine"

  validation {
    condition     = contains(["none", "quarantine", "reject"], var.dmarc_policy)
    error_message = "DMARC policy must be one of: none, quarantine, reject."
  }
}

variable "dmarc_report_email" {
  description = "Email address for DMARC reports"
  type        = string
  default     = ""
}

# ===========================================
# CONFIGURATION SET
# ===========================================

variable "custom_tracking_domain" {
  description = "Custom domain for email tracking. Leave empty to use default"
  type        = string
  default     = ""
}

variable "notification_sns_topic_arn" {
  description = "SNS topic ARN for bounce and complaint notifications"
  type        = string
  default     = ""
}

# ===========================================
# EMAIL RECEIVING
# ===========================================

variable "enable_email_receiving" {
  description = "Enable email receiving features"
  type        = bool
  default     = false
}

variable "incoming_email_bucket" {
  description = "S3 bucket name for storing incoming emails"
  type        = string
  default     = ""
}

variable "incoming_email_recipients" {
  description = "List of email addresses/domains to receive emails for"
  type        = list(string)
  default     = []
}

# ===========================================
# SENDER CONFIGURATION
# ===========================================

variable "allowed_sender_emails" {
  description = "List of allowed sender email addresses"
  type        = list(string)
  default     = []
}
