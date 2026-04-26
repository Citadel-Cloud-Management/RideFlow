# ===========================================
# RideFlow SSM Module Variables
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

variable "kms_key_id" {
  description = "KMS key ID for encrypting SecureString parameters"
  type        = string
  default     = ""
}

# ===========================================
# APPLICATION CONFIGURATION
# ===========================================

variable "app_name" {
  description = "Application name"
  type        = string
  default     = "RideFlow"
}

variable "app_version" {
  description = "Application version"
  type        = string
  default     = "1.0.0"
}

variable "feature_flags" {
  description = "Feature flags configuration"
  type        = map(bool)
  default = {
    enable_surge_pricing    = true
    enable_ride_sharing     = true
    enable_scheduled_rides  = true
    enable_ai_predictions   = true
    enable_fraud_detection  = true
    enable_real_time_tracking = true
  }
}

# ===========================================
# DATABASE CONFIGURATION
# ===========================================

variable "database_config" {
  description = "Database configuration parameters"
  type = object({
    host            = string
    port            = number
    name            = string
    max_connections = number
    ssl_mode        = string
  })
  default = {
    host            = "localhost"
    port            = 5432
    name            = "rideflow"
    max_connections = 100
    ssl_mode        = "require"
  }
}

# ===========================================
# CACHE CONFIGURATION
# ===========================================

variable "redis_config" {
  description = "Redis cache configuration parameters"
  type = object({
    host         = string
    port         = number
    default_ttl  = number
    cluster_mode = bool
  })
  default = {
    host         = "localhost"
    port         = 6379
    default_ttl  = 3600
    cluster_mode = false
  }
}

# ===========================================
# API CONFIGURATION
# ===========================================

variable "api_config" {
  description = "API configuration parameters"
  type = object({
    rate_limit   = number
    timeout      = number
    cors_origins = list(string)
    base_url     = string
  })
  default = {
    rate_limit   = 1000
    timeout      = 30
    cors_origins = ["*"]
    base_url     = "https://api.rideflow.com"
  }
}

# ===========================================
# SERVICE ENDPOINTS
# ===========================================

variable "service_endpoints" {
  description = "Map of microservice endpoints"
  type        = map(string)
  default = {
    ride-service         = "http://ride-service:8080"
    driver-service       = "http://driver-service:8080"
    payment-service      = "http://payment-service:8080"
    notification-service = "http://notification-service:8080"
    analytics-service    = "http://analytics-service:8080"
  }
}

# ===========================================
# AWS RESOURCE REFERENCES
# ===========================================

variable "sqs_queue_urls" {
  description = "Map of SQS queue URLs"
  type        = map(string)
  default     = {}
}

variable "sns_topic_arns" {
  description = "Map of SNS topic ARNs"
  type        = map(string)
  default     = {}
}

variable "s3_bucket_names" {
  description = "Map of S3 bucket names"
  type        = map(string)
  default     = {}
}

# ===========================================
# RIDE SERVICE CONFIGURATION
# ===========================================

variable "ride_config" {
  description = "Ride service configuration parameters"
  type = object({
    matching_radius_km    = number
    max_wait_time_minutes = number
    cancellation_fee      = number
    surge_multiplier_max  = number
  })
  default = {
    matching_radius_km    = 5
    max_wait_time_minutes = 10
    cancellation_fee      = 5.00
    surge_multiplier_max  = 3.0
  }
}

# ===========================================
# PAYMENT CONFIGURATION
# ===========================================

variable "payment_config" {
  description = "Payment service configuration parameters"
  type = object({
    currency       = string
    min_amount     = number
    max_amount     = number
    retry_attempts = number
  })
  default = {
    currency       = "USD"
    min_amount     = 1.00
    max_amount     = 500.00
    retry_attempts = 3
  }
}

# ===========================================
# SECURE PARAMETERS
# ===========================================

variable "google_maps_api_key" {
  description = "Google Maps API key (stored encrypted)"
  type        = string
  default     = ""
  sensitive   = true
}
