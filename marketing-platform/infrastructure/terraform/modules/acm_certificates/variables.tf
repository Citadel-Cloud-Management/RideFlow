# ===============================================================================
# ACM CERTIFICATES MODULE - Variables
# ===============================================================================

# -------------------------------------------------------------------------------
# GENERAL CONFIGURATION
# -------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources"
  type        = string
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# -------------------------------------------------------------------------------
# PRIMARY CERTIFICATE CONFIGURATION
# -------------------------------------------------------------------------------

variable "create_certificate" {
  description = "Whether to create the primary certificate"
  type        = bool
  default     = true
}

variable "domain_name" {
  description = "Primary domain name for the certificate"
  type        = string
}

variable "subject_alternative_names" {
  description = "List of subject alternative names (SANs)"
  type        = list(string)
  default     = []
}

variable "validation_method" {
  description = "Validation method for the certificate (DNS or EMAIL)"
  type        = string
  default     = "DNS"
  validation {
    condition     = contains(["DNS", "EMAIL"], var.validation_method)
    error_message = "Validation method must be DNS or EMAIL"
  }
}

variable "key_algorithm" {
  description = "Key algorithm for the certificate"
  type        = string
  default     = "RSA_2048"
  validation {
    condition     = contains(["RSA_2048", "RSA_3072", "RSA_4096", "EC_prime256v1", "EC_secp384r1", "EC_secp521r1"], var.key_algorithm)
    error_message = "Invalid key algorithm"
  }
}

variable "certificate_transparency_logging_preference" {
  description = "Certificate transparency logging preference"
  type        = string
  default     = "ENABLED"
  validation {
    condition     = var.certificate_transparency_logging_preference == null || contains(["ENABLED", "DISABLED"], var.certificate_transparency_logging_preference)
    error_message = "Must be ENABLED or DISABLED"
  }
}

# -------------------------------------------------------------------------------
# DNS VALIDATION CONFIGURATION
# -------------------------------------------------------------------------------

variable "create_route53_records" {
  description = "Whether to create Route53 validation records"
  type        = bool
  default     = true
}

variable "route53_zone_id" {
  description = "Route53 hosted zone ID for DNS validation"
  type        = string
  default     = null
}

variable "wait_for_validation" {
  description = "Whether to wait for certificate validation"
  type        = bool
  default     = true
}

variable "validation_timeout" {
  description = "Timeout for certificate validation"
  type        = string
  default     = "45m"
}

variable "validation_record_fqdns" {
  description = "FQDNs of validation records (when not creating Route53 records)"
  type        = list(string)
  default     = []
}

# -------------------------------------------------------------------------------
# CLOUDFRONT CERTIFICATE CONFIGURATION (us-east-1)
# -------------------------------------------------------------------------------

variable "create_cloudfront_certificate" {
  description = "Whether to create a certificate in us-east-1 for CloudFront"
  type        = bool
  default     = false
}

variable "cloudfront_domain_name" {
  description = "Domain name for CloudFront certificate (defaults to domain_name)"
  type        = string
  default     = null
}

variable "cloudfront_subject_alternative_names" {
  description = "SANs for CloudFront certificate (defaults to subject_alternative_names)"
  type        = list(string)
  default     = null
}

variable "cloudfront_validation_record_fqdns" {
  description = "FQDNs of CloudFront validation records (when not creating Route53 records)"
  type        = list(string)
  default     = []
}

# -------------------------------------------------------------------------------
# ADDITIONAL CERTIFICATES
# -------------------------------------------------------------------------------

variable "additional_certificates" {
  description = "Map of additional certificates to create"
  type = map(object({
    domain_name                                 = string
    subject_alternative_names                   = optional(list(string), [])
    validation_method                           = optional(string, "DNS")
    key_algorithm                               = optional(string)
    certificate_transparency_logging_preference = optional(string)
    route53_zone_id                             = optional(string)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# IMPORTED CERTIFICATES
# -------------------------------------------------------------------------------

variable "imported_certificates" {
  description = "Map of certificates to import"
  type = map(object({
    private_key       = string
    certificate_body  = string
    certificate_chain = optional(string)
  }))
  default   = {}
  sensitive = true
}
