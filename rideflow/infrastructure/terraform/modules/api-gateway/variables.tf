# ===========================================
# RideFlow API Gateway Module Variables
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
# CORS CONFIGURATION
# ===========================================

variable "cors_allow_origins" {
  description = "List of allowed origins for CORS"
  type        = list(string)
  default     = ["*"]
}

# ===========================================
# THROTTLING
# ===========================================

variable "throttle_rate_limit" {
  description = "Rate limit for API requests per second"
  type        = number
  default     = 1000
}

variable "throttle_burst_limit" {
  description = "Burst limit for API requests"
  type        = number
  default     = 2000
}

# ===========================================
# AUTHORIZATION
# ===========================================

variable "cognito_user_pool_arn" {
  description = "ARN of the Cognito User Pool for JWT authorization"
  type        = string
  default     = ""
}

variable "cognito_client_ids" {
  description = "List of Cognito app client IDs"
  type        = list(string)
  default     = []
}

variable "cognito_issuer" {
  description = "Cognito issuer URL for JWT validation"
  type        = string
  default     = ""
}

variable "lambda_authorizer_arn" {
  description = "ARN of Lambda authorizer function"
  type        = string
  default     = ""
}

# ===========================================
# VPC LINK
# ===========================================

variable "vpc_link_subnet_ids" {
  description = "Subnet IDs for VPC Link"
  type        = list(string)
  default     = []
}

variable "vpc_link_security_group_ids" {
  description = "Security group IDs for VPC Link"
  type        = list(string)
  default     = []
}

# ===========================================
# INTEGRATIONS
# ===========================================

variable "lambda_integrations" {
  description = "Map of Lambda integrations"
  type = map(object({
    function_name = string
    function_arn  = string
    route_key     = string
    auth_type     = string
    auth_scopes   = list(string)
    timeout_ms    = number
    description   = string
  }))
  default = {}
}

variable "http_integrations" {
  description = "Map of HTTP/ALB integrations"
  type = map(object({
    endpoint_url = string
    method       = string
    route_key    = string
    auth_type    = string
    auth_scopes  = list(string)
    use_vpc_link = bool
    timeout_ms   = number
    description  = string
  }))
  default = {}
}

# ===========================================
# CUSTOM DOMAIN
# ===========================================

variable "custom_domain" {
  description = "Custom domain name for API Gateway"
  type        = string
  default     = ""
}

variable "certificate_arn" {
  description = "ACM certificate ARN for custom domain"
  type        = string
  default     = ""
}

variable "route53_zone_id" {
  description = "Route 53 hosted zone ID for DNS record creation"
  type        = string
  default     = ""
}

variable "api_mapping_key" {
  description = "API mapping key for the custom domain (e.g., 'v1')"
  type        = string
  default     = ""
}

# ===========================================
# API KEY
# ===========================================

variable "create_api_key" {
  description = "Create an API key for the API"
  type        = bool
  default     = false
}

# ===========================================
# MONITORING
# ===========================================

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for CloudWatch alarm notifications"
  type        = string
  default     = ""
}

variable "alarm_5xx_threshold" {
  description = "Threshold for 5xx error alarm"
  type        = number
  default     = 10
}

variable "alarm_latency_threshold" {
  description = "Threshold for p99 latency alarm in milliseconds"
  type        = number
  default     = 3000
}
