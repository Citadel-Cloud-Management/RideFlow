# ===============================================================================
# ROUTE53 DNS MODULE - Variables
# ===============================================================================

# -------------------------------------------------------------------------------
# GENERAL CONFIGURATION
# -------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources"
  type        = string
}

variable "domain_name" {
  description = "Primary domain name for the hosted zone"
  type        = string
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# -------------------------------------------------------------------------------
# HOSTED ZONE CONFIGURATION
# -------------------------------------------------------------------------------

variable "create_hosted_zone" {
  description = "Whether to create a new hosted zone or use existing"
  type        = bool
  default     = false
}

variable "existing_zone_id" {
  description = "ID of existing hosted zone to use (required if create_hosted_zone is false)"
  type        = string
  default     = null
}

variable "zone_comment" {
  description = "Comment for the hosted zone"
  type        = string
  default     = "Managed by Terraform"
}

variable "force_destroy" {
  description = "Force destroy the hosted zone even if it contains records"
  type        = bool
  default     = false
}

variable "private_zone" {
  description = "Whether this is a private hosted zone"
  type        = bool
  default     = false
}

variable "vpc_id" {
  description = "VPC ID for private hosted zone"
  type        = string
  default     = null
}

variable "vpc_region" {
  description = "VPC region for private hosted zone"
  type        = string
  default     = null
}

# -------------------------------------------------------------------------------
# CLOUDFRONT RECORDS
# -------------------------------------------------------------------------------

variable "cloudfront_records" {
  description = "Map of CloudFront distribution records (A/AAAA with alias)"
  type = map(object({
    name                   = string
    cloudfront_domain_name = string
    cloudfront_zone_id     = string
    evaluate_target_health = optional(bool, false)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# API GATEWAY RECORDS
# -------------------------------------------------------------------------------

variable "api_gateway_records" {
  description = "Map of API Gateway custom domain records"
  type = map(object({
    name                     = string
    api_gateway_domain_name  = string
    api_gateway_zone_id      = string
    evaluate_target_health   = optional(bool, true)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# ALB/ELB RECORDS
# -------------------------------------------------------------------------------

variable "alb_records" {
  description = "Map of ALB/ELB records"
  type = map(object({
    name                   = string
    alb_dns_name           = string
    alb_zone_id            = string
    evaluate_target_health = optional(bool, true)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# SIMPLE RECORDS
# -------------------------------------------------------------------------------

variable "cname_records" {
  description = "Map of CNAME records"
  type = map(object({
    name  = string
    value = string
    ttl   = optional(number, 300)
  }))
  default = {}
}

variable "a_records" {
  description = "Map of A records (non-alias)"
  type = map(object({
    name   = string
    values = list(string)
    ttl    = optional(number, 300)
  }))
  default = {}
}

variable "aaaa_records" {
  description = "Map of AAAA records (non-alias)"
  type = map(object({
    name   = string
    values = list(string)
    ttl    = optional(number, 300)
  }))
  default = {}
}

variable "txt_records" {
  description = "Map of TXT records"
  type = map(object({
    name   = string
    values = list(string)
    ttl    = optional(number, 300)
  }))
  default = {}
}

variable "mx_records" {
  description = "Map of MX records"
  type = map(object({
    name   = string
    values = list(string)
    ttl    = optional(number, 300)
  }))
  default = {}
}

variable "ns_records" {
  description = "Map of NS records (for delegation)"
  type = map(object({
    name   = string
    values = list(string)
    ttl    = optional(number, 172800)
  }))
  default = {}
}

variable "caa_records" {
  description = "Map of CAA records"
  type = map(object({
    name   = string
    values = list(string)
    ttl    = optional(number, 300)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# HEALTH CHECKS
# -------------------------------------------------------------------------------

variable "health_checks" {
  description = "Map of health checks"
  type = map(object({
    type                            = string  # HTTP, HTTPS, TCP, CALCULATED, CLOUDWATCH_METRIC
    fqdn                            = optional(string)
    ip_address                      = optional(string)
    port                            = optional(number)
    resource_path                   = optional(string, "/")
    failure_threshold               = optional(number, 3)
    request_interval                = optional(number, 30)
    enable_sni                      = optional(bool, true)
    regions                         = optional(list(string))
    # For CALCULATED type
    child_health_threshold          = optional(number)
    child_healthchecks              = optional(list(string))
    # For CLOUDWATCH_METRIC type
    cloudwatch_alarm_name           = optional(string)
    cloudwatch_alarm_region         = optional(string)
    insufficient_data_health_status = optional(string, "LastKnownStatus")
  }))
  default = {}
}

variable "create_health_check_alarms" {
  description = "Create CloudWatch alarms for health checks"
  type        = bool
  default     = true
}

variable "alarm_actions" {
  description = "List of ARNs to notify when alarm triggers"
  type        = list(string)
  default     = []
}

variable "ok_actions" {
  description = "List of ARNs to notify when alarm returns to OK"
  type        = list(string)
  default     = []
}

# -------------------------------------------------------------------------------
# FAILOVER RECORDS
# -------------------------------------------------------------------------------

variable "failover_records" {
  description = "Map of failover routing records"
  type = map(object({
    name                      = string
    type                      = string
    ttl                       = optional(number, 60)
    primary_health_check_id   = string
    primary_records           = optional(list(string))
    primary_alias = optional(object({
      name                   = string
      zone_id                = string
      evaluate_target_health = optional(bool, true)
    }))
    secondary_health_check_id = optional(string)
    secondary_records         = optional(list(string))
    secondary_alias = optional(object({
      name                   = string
      zone_id                = string
      evaluate_target_health = optional(bool, true)
    }))
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# WEIGHTED RECORDS
# -------------------------------------------------------------------------------

variable "weighted_records" {
  description = "Map of weighted routing records"
  type = map(object({
    name            = string
    type            = string
    weight          = number
    ttl             = optional(number, 300)
    records         = optional(list(string))
    health_check_id = optional(string)
    alias = optional(object({
      name                   = string
      zone_id                = string
      evaluate_target_health = optional(bool, true)
    }))
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# LATENCY BASED RECORDS
# -------------------------------------------------------------------------------

variable "latency_records" {
  description = "Map of latency-based routing records"
  type = map(object({
    name            = string
    type            = string
    region          = string
    ttl             = optional(number, 300)
    records         = optional(list(string))
    health_check_id = optional(string)
    alias = optional(object({
      name                   = string
      zone_id                = string
      evaluate_target_health = optional(bool, true)
    }))
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# GEOLOCATION RECORDS
# -------------------------------------------------------------------------------

variable "geolocation_records" {
  description = "Map of geolocation routing records"
  type = map(object({
    name            = string
    type            = string
    continent       = optional(string)
    country         = optional(string)
    subdivision     = optional(string)
    ttl             = optional(number, 300)
    records         = optional(list(string))
    health_check_id = optional(string)
    alias = optional(object({
      name                   = string
      zone_id                = string
      evaluate_target_health = optional(bool, true)
    }))
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# DNSSEC CONFIGURATION
# -------------------------------------------------------------------------------

variable "enable_dnssec" {
  description = "Enable DNSSEC for the hosted zone"
  type        = bool
  default     = false
}

variable "dnssec_kms_key_arn" {
  description = "ARN of KMS key for DNSSEC signing (must be in us-east-1)"
  type        = string
  default     = null
}

# -------------------------------------------------------------------------------
# QUERY LOGGING
# -------------------------------------------------------------------------------

variable "enable_query_logging" {
  description = "Enable Route53 query logging"
  type        = bool
  default     = false
}

variable "query_log_group_arn" {
  description = "ARN of CloudWatch log group for query logging"
  type        = string
  default     = null
}
