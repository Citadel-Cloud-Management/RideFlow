# ===========================================
# RideFlow Secrets Manager Module Variables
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
# KMS CONFIGURATION
# ===========================================

variable "create_kms_key" {
  description = "Create a new KMS key for secrets encryption"
  type        = bool
  default     = true
}

variable "kms_key_arn" {
  description = "ARN of existing KMS key for secrets encryption (if not creating new)"
  type        = string
  default     = ""
}

# ===========================================
# DATABASE CREDENTIALS
# ===========================================

variable "database_credentials" {
  description = "Database connection credentials"
  type = object({
    username = string
    password = string
    host     = string
    port     = number
    database = string
    engine   = string
  })
  default   = null
  sensitive = true
}

# ===========================================
# REDIS CREDENTIALS
# ===========================================

variable "redis_credentials" {
  description = "Redis connection credentials"
  type = object({
    host     = string
    port     = number
    password = string
  })
  default   = null
  sensitive = true
}

# ===========================================
# PAYMENT GATEWAY CREDENTIALS
# ===========================================

variable "payment_gateway_credentials" {
  description = "Payment gateway API credentials"
  type = object({
    stripe_api_key         = string
    stripe_webhook_secret  = string
    stripe_publishable_key = string
  })
  default   = null
  sensitive = true
}

# ===========================================
# THIRD PARTY API KEYS
# ===========================================

variable "third_party_api_keys" {
  description = "Third party service API keys"
  type = object({
    google_maps_api_key = string
    twilio_account_sid  = string
    twilio_auth_token   = string
    sendgrid_api_key    = string
    firebase_api_key    = string
  })
  default   = null
  sensitive = true
}

# ===========================================
# MICROSERVICES
# ===========================================

variable "microservice_names" {
  description = "List of microservice names for service-to-service credentials"
  type        = list(string)
  default = [
    "api-gateway",
    "ride-service",
    "driver-service",
    "payment-service",
    "notification-service",
    "analytics-service"
  ]
}

# ===========================================
# SECRET ROTATION CONFIGURATION
# Addresses: CRITICAL Finding DATA-002
# ===========================================

# DATABASE ROTATION
variable "enable_database_rotation" {
  description = "Enable automatic rotation for database credentials"
  type        = bool
  default     = true
}

variable "database_rotation_days" {
  description = "Number of days between automatic database credential rotation (30 days recommended)"
  type        = number
  default     = 30

  validation {
    condition     = var.database_rotation_days >= 1 && var.database_rotation_days <= 365
    error_message = "Database rotation days must be between 1 and 365."
  }
}

variable "rds_endpoint" {
  description = "RDS endpoint for database rotation Lambda to connect"
  type        = string
  default     = ""
}

variable "rds_instance_arn" {
  description = "ARN of the RDS instance for IAM permissions"
  type        = string
  default     = ""
}

# APPLICATION SECRETS ROTATION
variable "enable_app_secrets_rotation" {
  description = "Enable automatic rotation for application secrets (JWT, API keys, etc.)"
  type        = bool
  default     = true
}

variable "app_secrets_rotation_days" {
  description = "Number of days between automatic application secret rotation (30 days recommended)"
  type        = number
  default     = 30

  validation {
    condition     = var.app_secrets_rotation_days >= 1 && var.app_secrets_rotation_days <= 365
    error_message = "App secrets rotation days must be between 1 and 365."
  }
}

# ENCRYPTION KEY ROTATION
variable "enable_encryption_key_rotation" {
  description = "Enable automatic rotation for encryption keys (data encryption, PII encryption)"
  type        = bool
  default     = true
}

variable "encryption_key_rotation_days" {
  description = "Number of days between automatic encryption key rotation (30 days recommended)"
  type        = number
  default     = 30

  validation {
    condition     = var.encryption_key_rotation_days >= 1 && var.encryption_key_rotation_days <= 365
    error_message = "Encryption key rotation days must be between 1 and 365."
  }
}

# SERVICE CREDENTIALS ROTATION
variable "enable_service_credentials_rotation" {
  description = "Enable automatic rotation for microservice API credentials"
  type        = bool
  default     = true
}

variable "service_credentials_rotation_days" {
  description = "Number of days between automatic service credentials rotation (30 days recommended)"
  type        = number
  default     = 30

  validation {
    condition     = var.service_credentials_rotation_days >= 1 && var.service_credentials_rotation_days <= 365
    error_message = "Service credentials rotation days must be between 1 and 365."
  }
}

# MONITORING AND ALERTING
variable "enable_rotation_monitoring" {
  description = "Enable CloudWatch monitoring and alarms for secret rotation"
  type        = bool
  default     = true
}

variable "rotation_alarm_actions" {
  description = "List of ARNs to notify when rotation fails (SNS topics)"
  type        = list(string)
  default     = []
}

# LEGACY VARIABLES (kept for backwards compatibility)
variable "rotation_lambda_arn" {
  description = "DEPRECATED: Lambda function ARN for secret rotation (use enable_*_rotation flags instead)"
  type        = string
  default     = ""
}

variable "rotation_days" {
  description = "DEPRECATED: Use specific rotation_days variables instead"
  type        = number
  default     = 30
}
