#------------------------------------------------------------------------------
# WAF & Shield Module - Variables
# Terraform module for AWS WAF and Shield Advanced protection
#------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources"
  type        = string

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9-]*$", var.name_prefix))
    error_message = "name_prefix must start with a letter and contain only alphanumeric characters and hyphens"
  }
}

variable "enable_rate_limiting" {
  description = "Enable rate limiting rule to protect against DDoS and brute force attacks"
  type        = bool
  default     = true
}

variable "rate_limit" {
  description = "Maximum number of requests allowed per 5-minute period per IP address"
  type        = number
  default     = 2000

  validation {
    condition     = var.rate_limit >= 100 && var.rate_limit <= 2000000000
    error_message = "rate_limit must be between 100 and 2,000,000,000"
  }
}

variable "enable_sql_injection" {
  description = "Enable AWS managed SQL injection protection rule"
  type        = bool
  default     = true
}

variable "enable_xss" {
  description = "Enable AWS managed cross-site scripting (XSS) protection rule"
  type        = bool
  default     = true
}

variable "enable_geo_blocking" {
  description = "Enable geographic blocking to restrict access from specific countries"
  type        = bool
  default     = false
}

variable "blocked_countries" {
  description = "List of ISO 3166-1 alpha-2 country codes to block (e.g., ['RU', 'CN', 'KP'])"
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for c in var.blocked_countries : can(regex("^[A-Z]{2}$", c))])
    error_message = "blocked_countries must contain valid ISO 3166-1 alpha-2 country codes (2 uppercase letters)"
  }
}

variable "enable_shield_advanced" {
  description = "Enable AWS Shield Advanced for enhanced DDoS protection (additional costs apply, recommended for production)"
  type        = bool
  default     = false
}

variable "enable_ip_reputation" {
  description = "Enable AWS managed IP reputation rule to block known malicious IPs"
  type        = bool
  default     = true
}

variable "enable_common_rule_set" {
  description = "Enable AWS managed common rule set for general web application protection"
  type        = bool
  default     = true
}

variable "enable_known_bad_inputs" {
  description = "Enable AWS managed known bad inputs rule set"
  type        = bool
  default     = true
}

variable "custom_ip_block_list" {
  description = "List of IP addresses or CIDR blocks to explicitly block"
  type        = list(string)
  default     = []

  validation {
    condition = alltrue([
      for ip in var.custom_ip_block_list :
      can(cidrhost(ip, 0)) || can(regex("^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$", ip))
    ])
    error_message = "custom_ip_block_list must contain valid IP addresses or CIDR blocks"
  }
}

variable "custom_ip_allow_list" {
  description = "List of IP addresses or CIDR blocks to explicitly allow (bypass other rules)"
  type        = list(string)
  default     = []

  validation {
    condition = alltrue([
      for ip in var.custom_ip_allow_list :
      can(cidrhost(ip, 0)) || can(regex("^\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}$", ip))
    ])
    error_message = "custom_ip_allow_list must contain valid IP addresses or CIDR blocks"
  }
}

variable "enable_logging" {
  description = "Enable WAF logging to CloudWatch Logs"
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "Number of days to retain WAF logs in CloudWatch"
  type        = number
  default     = 30

  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1827, 3653], var.log_retention_days)
    error_message = "log_retention_days must be a valid CloudWatch Logs retention period"
  }
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}
