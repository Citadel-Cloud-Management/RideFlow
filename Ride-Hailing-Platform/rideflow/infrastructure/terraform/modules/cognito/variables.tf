# ===========================================
# RideFlow Cognito Module Variables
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

variable "domain_name" {
  description = "Domain name for API resource server"
  type        = string
}

# ===========================================
# PASSWORD POLICY
# ===========================================

variable "password_minimum_length" {
  description = "Minimum password length"
  type        = number
  default     = 8
}

variable "password_require_symbols" {
  description = "Require symbols in password"
  type        = bool
  default     = true
}

# ===========================================
# MFA CONFIGURATION
# ===========================================

variable "mfa_configuration" {
  description = "MFA configuration (OFF, ON, OPTIONAL)"
  type        = string
  default     = "OPTIONAL"

  validation {
    condition     = contains(["OFF", "ON", "OPTIONAL"], var.mfa_configuration)
    error_message = "MFA configuration must be one of: OFF, ON, OPTIONAL."
  }
}

# ===========================================
# EMAIL CONFIGURATION
# ===========================================

variable "ses_email_identity" {
  description = "SES email identity ARN for sending emails"
  type        = string
  default     = ""
}

variable "from_email_address" {
  description = "From email address for Cognito emails"
  type        = string
  default     = ""
}

variable "reply_to_email_address" {
  description = "Reply-to email address for Cognito emails"
  type        = string
  default     = ""
}

# ===========================================
# CUSTOM DOMAIN
# ===========================================

variable "custom_domain" {
  description = "Custom domain for Cognito hosted UI"
  type        = string
  default     = ""
}

variable "custom_domain_certificate_arn" {
  description = "ACM certificate ARN for custom domain"
  type        = string
  default     = ""
}

# ===========================================
# IAM ROLES
# ===========================================

variable "rider_role_arn" {
  description = "IAM role ARN for rider users"
  type        = string
  default     = ""
}

variable "driver_role_arn" {
  description = "IAM role ARN for driver users"
  type        = string
  default     = ""
}

variable "admin_role_arn" {
  description = "IAM role ARN for admin users"
  type        = string
  default     = ""
}

variable "support_role_arn" {
  description = "IAM role ARN for support users"
  type        = string
  default     = ""
}

# ===========================================
# APP CLIENT CALLBACK URLS
# ===========================================

variable "rider_app_callback_urls" {
  description = "Callback URLs for rider app client"
  type        = list(string)
  default     = ["rideflow://callback"]
}

variable "rider_app_logout_urls" {
  description = "Logout URLs for rider app client"
  type        = list(string)
  default     = ["rideflow://logout"]
}

variable "driver_app_callback_urls" {
  description = "Callback URLs for driver app client"
  type        = list(string)
  default     = ["rideflow-driver://callback"]
}

variable "driver_app_logout_urls" {
  description = "Logout URLs for driver app client"
  type        = list(string)
  default     = ["rideflow-driver://logout"]
}

variable "admin_dashboard_callback_urls" {
  description = "Callback URLs for admin dashboard client"
  type        = list(string)
  default     = ["https://admin.rideflow.com/callback"]
}

variable "admin_dashboard_logout_urls" {
  description = "Logout URLs for admin dashboard client"
  type        = list(string)
  default     = ["https://admin.rideflow.com/logout"]
}

# ===========================================
# LAMBDA TRIGGERS
# ===========================================

variable "enable_lambda_triggers" {
  description = "Enable Lambda triggers for Cognito"
  type        = bool
  default     = false
}

variable "lambda_pre_sign_up_arn" {
  description = "Lambda ARN for pre sign-up trigger"
  type        = string
  default     = ""
}

variable "lambda_post_confirmation_arn" {
  description = "Lambda ARN for post confirmation trigger"
  type        = string
  default     = ""
}

variable "lambda_pre_authentication_arn" {
  description = "Lambda ARN for pre authentication trigger"
  type        = string
  default     = ""
}

variable "lambda_post_authentication_arn" {
  description = "Lambda ARN for post authentication trigger"
  type        = string
  default     = ""
}

variable "lambda_custom_message_arn" {
  description = "Lambda ARN for custom message trigger"
  type        = string
  default     = ""
}

variable "lambda_define_auth_challenge_arn" {
  description = "Lambda ARN for define auth challenge trigger"
  type        = string
  default     = ""
}

variable "lambda_create_auth_challenge_arn" {
  description = "Lambda ARN for create auth challenge trigger"
  type        = string
  default     = ""
}

variable "lambda_verify_auth_challenge_arn" {
  description = "Lambda ARN for verify auth challenge trigger"
  type        = string
  default     = ""
}

variable "lambda_pre_token_generation_arn" {
  description = "Lambda ARN for pre token generation trigger"
  type        = string
  default     = ""
}

variable "lambda_user_migration_arn" {
  description = "Lambda ARN for user migration trigger"
  type        = string
  default     = ""
}

# ===========================================
# SOCIAL IDENTITY PROVIDERS
# ===========================================

variable "google_client_id" {
  description = "Google OAuth client ID for social sign-in"
  type        = string
  default     = ""
}

# ===========================================
# API GATEWAY
# ===========================================

variable "api_gateway_arn" {
  description = "API Gateway ARN for authenticated role permissions"
  type        = string
  default     = ""
}
