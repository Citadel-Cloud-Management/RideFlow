# ===============================================================================
# SES EMAIL MODULE - Variables
# ===============================================================================

# -------------------------------------------------------------------------------
# GENERAL CONFIGURATION
# -------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources"
  type        = string
}

variable "domain_name" {
  description = "Domain name for SES identity"
  type        = string
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# -------------------------------------------------------------------------------
# ROUTE53 CONFIGURATION
# -------------------------------------------------------------------------------

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for DNS records"
  type        = string
  default     = null
}

variable "create_route53_records" {
  description = "Whether to create Route53 DNS records"
  type        = bool
  default     = true
}

variable "enable_verification" {
  description = "Enable domain verification"
  type        = bool
  default     = true
}

# -------------------------------------------------------------------------------
# SPF CONFIGURATION
# -------------------------------------------------------------------------------

variable "enable_spf" {
  description = "Enable SPF record creation"
  type        = bool
  default     = true
}

variable "spf_record" {
  description = "SPF record value"
  type        = string
  default     = "v=spf1 include:amazonses.com ~all"
}

# -------------------------------------------------------------------------------
# DMARC CONFIGURATION
# -------------------------------------------------------------------------------

variable "enable_dmarc" {
  description = "Enable DMARC record creation"
  type        = bool
  default     = true
}

variable "dmarc_record" {
  description = "DMARC record value"
  type        = string
  default     = "v=DMARC1; p=quarantine; rua=mailto:dmarc@example.com; pct=100"
}

# -------------------------------------------------------------------------------
# MAIL FROM CONFIGURATION
# -------------------------------------------------------------------------------

variable "enable_mail_from" {
  description = "Enable custom MAIL FROM domain"
  type        = bool
  default     = true
}

variable "mail_from_subdomain" {
  description = "Subdomain for MAIL FROM address"
  type        = string
  default     = "mail"
}

variable "mail_from_behavior_on_failure" {
  description = "Behavior when MAIL FROM domain verification fails"
  type        = string
  default     = "UseDefaultValue"
  validation {
    condition     = contains(["UseDefaultValue", "RejectMessage"], var.mail_from_behavior_on_failure)
    error_message = "Must be one of: UseDefaultValue, RejectMessage"
  }
}

# -------------------------------------------------------------------------------
# CONFIGURATION SET
# -------------------------------------------------------------------------------

variable "enable_reputation_metrics" {
  description = "Enable reputation metrics for configuration set"
  type        = bool
  default     = true
}

variable "enable_sending" {
  description = "Enable email sending for configuration set"
  type        = bool
  default     = true
}

variable "tls_policy" {
  description = "TLS policy for configuration set (Require or Optional)"
  type        = string
  default     = "Require"
  validation {
    condition     = var.tls_policy == null || contains(["Require", "Optional"], var.tls_policy)
    error_message = "TLS policy must be one of: Require, Optional"
  }
}

variable "custom_redirect_domain" {
  description = "Custom domain for click and open tracking"
  type        = string
  default     = null
}

# -------------------------------------------------------------------------------
# EVENT DESTINATIONS - SNS
# -------------------------------------------------------------------------------

variable "sns_event_destinations" {
  description = "Map of SNS event destinations"
  type = map(object({
    topic_arn      = string
    matching_types = list(string)
    enabled        = optional(bool, true)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# EVENT DESTINATIONS - CloudWatch
# -------------------------------------------------------------------------------

variable "cloudwatch_event_destinations" {
  description = "Map of CloudWatch event destinations"
  type = map(object({
    matching_types = list(string)
    default_value  = string
    dimension_name = string
    value_source   = string
    enabled        = optional(bool, true)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# EVENT DESTINATIONS - Kinesis Firehose
# -------------------------------------------------------------------------------

variable "kinesis_event_destinations" {
  description = "Map of Kinesis Firehose event destinations"
  type = map(object({
    stream_arn     = string
    role_arn       = string
    matching_types = list(string)
    enabled        = optional(bool, true)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# EMAIL IDENTITIES
# -------------------------------------------------------------------------------

variable "email_identities" {
  description = "List of individual email addresses to verify"
  type        = list(string)
  default     = []
}

# -------------------------------------------------------------------------------
# RECEIVING CONFIGURATION
# -------------------------------------------------------------------------------

variable "enable_receiving" {
  description = "Enable email receiving"
  type        = bool
  default     = false
}

variable "activate_receipt_rules" {
  description = "Activate the receipt rule set"
  type        = bool
  default     = false
}

variable "receipt_rules" {
  description = "Map of receipt rules for incoming email"
  type = map(object({
    recipients   = list(string)
    enabled      = optional(bool, true)
    scan_enabled = optional(bool, true)
    tls_policy   = optional(string, "Require")
    s3_action = optional(object({
      bucket_name       = string
      object_key_prefix = optional(string, "")
      kms_key_arn       = optional(string)
      position          = number
    }))
    sns_action = optional(object({
      topic_arn = string
      position  = number
      encoding  = optional(string, "UTF-8")
    }))
    lambda_action = optional(object({
      function_arn    = string
      position        = number
      invocation_type = optional(string, "Event")
    }))
    stop_action = optional(object({
      scope    = string
      position = number
    }))
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# EMAIL TEMPLATES
# -------------------------------------------------------------------------------

variable "email_templates" {
  description = "Map of email templates to create"
  type = map(object({
    subject = string
    html    = optional(string)
    text    = optional(string)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# IAM CONFIGURATION
# -------------------------------------------------------------------------------

variable "create_sending_role" {
  description = "Create IAM role for SES sending"
  type        = bool
  default     = true
}

variable "sending_role_principals" {
  description = "AWS services that can assume the sending role"
  type        = list(string)
  default     = ["lambda.amazonaws.com", "ecs-tasks.amazonaws.com"]
}

variable "allowed_from_addresses" {
  description = "List of allowed from email addresses"
  type        = list(string)
  default     = []
}

# -------------------------------------------------------------------------------
# CLOUDWATCH ALARMS
# -------------------------------------------------------------------------------

variable "create_cloudwatch_alarms" {
  description = "Create CloudWatch alarms for SES metrics"
  type        = bool
  default     = true
}

variable "bounce_rate_threshold" {
  description = "Threshold for bounce rate alarm (percentage)"
  type        = number
  default     = 0.05  # 5%
}

variable "complaint_rate_threshold" {
  description = "Threshold for complaint rate alarm (percentage)"
  type        = number
  default     = 0.001  # 0.1%
}

variable "alarm_actions" {
  description = "List of ARNs to notify when alarm triggers"
  type        = list(string)
  default     = []
}
