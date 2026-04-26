################################################################################
# Cognito Auth Module - Variables
# Marketing SaaS Platform
################################################################################

variable "name_prefix" {
  description = "Prefix for resource names"
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9-]+$", var.name_prefix))
    error_message = "Name prefix must contain only lowercase letters, numbers, and hyphens."
  }
}

variable "password_policy" {
  description = "Password policy configuration for the user pool"
  type = object({
    minimum_length                   = number
    require_lowercase                = bool
    require_uppercase                = bool
    require_numbers                  = bool
    require_symbols                  = bool
    temporary_password_validity_days = number
  })

  default = {
    minimum_length                   = 12
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = true
    temporary_password_validity_days = 7
  }

  validation {
    condition     = var.password_policy.minimum_length >= 8 && var.password_policy.minimum_length <= 99
    error_message = "Password minimum length must be between 8 and 99 characters."
  }

  validation {
    condition     = var.password_policy.temporary_password_validity_days >= 1 && var.password_policy.temporary_password_validity_days <= 365
    error_message = "Temporary password validity must be between 1 and 365 days."
  }
}

variable "mfa_configuration" {
  description = "MFA configuration: OFF, ON, or OPTIONAL"
  type        = string
  default     = "OPTIONAL"

  validation {
    condition     = contains(["OFF", "ON", "OPTIONAL"], var.mfa_configuration)
    error_message = "MFA configuration must be one of: OFF, ON, OPTIONAL."
  }
}

variable "ses_email_identity" {
  description = "ARN of the SES verified email identity for sending emails"
  type        = string

  validation {
    condition     = can(regex("^arn:aws:ses:[a-z0-9-]+:[0-9]+:identity/.+$", var.ses_email_identity))
    error_message = "SES email identity must be a valid SES identity ARN."
  }
}

variable "from_email" {
  description = "The email address to use as the sender for Cognito emails"
  type        = string

  validation {
    condition     = can(regex("^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$", var.from_email))
    error_message = "From email must be a valid email address."
  }
}

variable "app_clients" {
  description = "Map of app client configurations"
  type = map(object({
    generate_secret        = bool
    access_token_validity  = number
    id_token_validity      = number
    refresh_token_validity = number
    oauth_flows            = list(string)
    oauth_scopes           = list(string)
    api_scopes             = list(string)
    callback_urls          = list(string)
    logout_urls            = list(string)
    explicit_auth_flows    = list(string)
  }))

  default = {
    web = {
      generate_secret        = false
      access_token_validity  = 1
      id_token_validity      = 1
      refresh_token_validity = 30
      oauth_flows            = ["code"]
      oauth_scopes           = ["email", "openid", "profile"]
      api_scopes             = ["campaigns.read", "campaigns.write", "analytics.read", "content.read", "content.write"]
      callback_urls          = ["https://localhost:3000/callback"]
      logout_urls            = ["https://localhost:3000/logout"]
      explicit_auth_flows = [
        "ALLOW_USER_SRP_AUTH",
        "ALLOW_REFRESH_TOKEN_AUTH"
      ]
    }
    api = {
      generate_secret        = true
      access_token_validity  = 1
      id_token_validity      = 1
      refresh_token_validity = 7
      oauth_flows            = ["client_credentials"]
      oauth_scopes           = []
      api_scopes             = ["campaigns.read", "campaigns.write", "analytics.read", "analytics.write", "content.read", "content.write", "email.read", "email.write", "social.read", "social.write", "seo.read", "seo.write"]
      callback_urls          = []
      logout_urls            = []
      explicit_auth_flows = [
        "ALLOW_USER_SRP_AUTH",
        "ALLOW_REFRESH_TOKEN_AUTH"
      ]
    }
  }

  validation {
    condition = alltrue([
      for k, v in var.app_clients : alltrue([
        for flow in v.oauth_flows : contains(["code", "implicit", "client_credentials"], flow)
      ])
    ])
    error_message = "OAuth flows must be one of: code, implicit, client_credentials."
  }

  validation {
    condition = alltrue([
      for k, v in var.app_clients : v.access_token_validity >= 1 && v.access_token_validity <= 24
    ])
    error_message = "Access token validity must be between 1 and 24 hours."
  }

  validation {
    condition = alltrue([
      for k, v in var.app_clients : v.refresh_token_validity >= 1 && v.refresh_token_validity <= 3650
    ])
    error_message = "Refresh token validity must be between 1 and 3650 days."
  }
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

################################################################################
# Optional Lambda Trigger Variables (for future use)
################################################################################

variable "pre_signup_lambda_arn" {
  description = "ARN of the pre-signup Lambda trigger"
  type        = string
  default     = null
}

variable "post_confirmation_lambda_arn" {
  description = "ARN of the post-confirmation Lambda trigger"
  type        = string
  default     = null
}

variable "pre_authentication_lambda_arn" {
  description = "ARN of the pre-authentication Lambda trigger"
  type        = string
  default     = null
}

variable "post_authentication_lambda_arn" {
  description = "ARN of the post-authentication Lambda trigger"
  type        = string
  default     = null
}

variable "custom_message_lambda_arn" {
  description = "ARN of the custom message Lambda trigger"
  type        = string
  default     = null
}

variable "pre_token_generation_lambda_arn" {
  description = "ARN of the pre-token generation Lambda trigger"
  type        = string
  default     = null
}

variable "user_migration_lambda_arn" {
  description = "ARN of the user migration Lambda trigger"
  type        = string
  default     = null
}
