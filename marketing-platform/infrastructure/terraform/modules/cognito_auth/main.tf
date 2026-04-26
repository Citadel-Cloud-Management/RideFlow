################################################################################
# Cognito Auth Module - Marketing SaaS Platform
# AWS-native authentication with Cognito User Pools
################################################################################

locals {
  user_pool_name = "${var.name_prefix}-user-pool"
}

################################################################################
# Cognito User Pool
################################################################################

resource "aws_cognito_user_pool" "main" {
  name = local.user_pool_name

  # Username configuration
  username_attributes      = ["email"]
  auto_verified_attributes = ["email"]

  # Account recovery
  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
  }

  # Password policy
  password_policy {
    minimum_length                   = var.password_policy.minimum_length
    require_lowercase                = var.password_policy.require_lowercase
    require_uppercase                = var.password_policy.require_uppercase
    require_numbers                  = var.password_policy.require_numbers
    require_symbols                  = var.password_policy.require_symbols
    temporary_password_validity_days = var.password_policy.temporary_password_validity_days
  }

  # MFA configuration
  mfa_configuration = var.mfa_configuration

  dynamic "software_token_mfa_configuration" {
    for_each = var.mfa_configuration != "OFF" ? [1] : []
    content {
      enabled = true
    }
  }

  # Email configuration via SES
  email_configuration {
    email_sending_account  = "DEVELOPER"
    source_arn             = var.ses_email_identity
    from_email_address     = var.from_email
    reply_to_email_address = var.from_email
  }

  # Verification message templates
  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Your Marketing Platform Verification Code"
    email_message        = "Your verification code is {####}. This code expires in 24 hours."
  }

  # User attribute schema for marketing users
  schema {
    name                     = "email"
    attribute_data_type      = "String"
    required                 = true
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 5
      max_length = 256
    }
  }

  schema {
    name                     = "organization_id"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 128
    }
  }

  schema {
    name                     = "organization_name"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 256
    }
  }

  schema {
    name                     = "user_role"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 64
    }
  }

  schema {
    name                     = "subscription_tier"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 32
    }
  }

  schema {
    name                     = "marketing_consent"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 10
    }
  }

  schema {
    name                     = "timezone"
    attribute_data_type      = "String"
    required                 = false
    mutable                  = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 64
    }
  }

  # Admin create user config
  admin_create_user_config {
    allow_admin_create_user_only = false

    invite_message_template {
      email_subject = "Welcome to Marketing Platform - Your Account"
      email_message = "Your username is {username} and temporary password is {####}. Please login and change your password."
      sms_message   = "Your username is {username} and temporary password is {####}."
    }
  }

  # User pool add-ons
  user_pool_add_ons {
    advanced_security_mode = "ENFORCED"
  }

  # Device tracking
  device_configuration {
    challenge_required_on_new_device      = true
    device_only_remembered_on_user_prompt = true
  }

  # Deletion protection
  deletion_protection = "ACTIVE"

  tags = merge(var.tags, {
    Name      = local.user_pool_name
    Component = "authentication"
  })
}

################################################################################
# User Pool Domain
################################################################################

resource "aws_cognito_user_pool_domain" "main" {
  domain       = "${var.name_prefix}-auth"
  user_pool_id = aws_cognito_user_pool.main.id
}

################################################################################
# Resource Server for API Scopes
################################################################################

resource "aws_cognito_resource_server" "marketing_api" {
  identifier   = "marketing-api"
  name         = "Marketing Platform API"
  user_pool_id = aws_cognito_user_pool.main.id

  # API scopes for fine-grained access control
  scope {
    scope_name        = "campaigns.read"
    scope_description = "Read access to marketing campaigns"
  }

  scope {
    scope_name        = "campaigns.write"
    scope_description = "Write access to marketing campaigns"
  }

  scope {
    scope_name        = "analytics.read"
    scope_description = "Read access to analytics data"
  }

  scope {
    scope_name        = "analytics.write"
    scope_description = "Write access to analytics data"
  }

  scope {
    scope_name        = "content.read"
    scope_description = "Read access to content management"
  }

  scope {
    scope_name        = "content.write"
    scope_description = "Write access to content management"
  }

  scope {
    scope_name        = "email.read"
    scope_description = "Read access to email service"
  }

  scope {
    scope_name        = "email.write"
    scope_description = "Write and send emails"
  }

  scope {
    scope_name        = "social.read"
    scope_description = "Read access to social media management"
  }

  scope {
    scope_name        = "social.write"
    scope_description = "Write and publish to social media"
  }

  scope {
    scope_name        = "seo.read"
    scope_description = "Read access to SEO data"
  }

  scope {
    scope_name        = "seo.write"
    scope_description = "Write access to SEO configurations"
  }

  scope {
    scope_name        = "admin"
    scope_description = "Full administrative access"
  }
}

################################################################################
# User Pool Groups
################################################################################

resource "aws_cognito_user_group" "admin" {
  name         = "admin"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Platform administrators with full access"
  precedence   = 1
}

resource "aws_cognito_user_group" "manager" {
  name         = "manager"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Marketing managers with elevated access"
  precedence   = 10
}

resource "aws_cognito_user_group" "user" {
  name         = "user"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Standard marketing users"
  precedence   = 100
}

resource "aws_cognito_user_group" "readonly" {
  name         = "readonly"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Read-only users for reporting and analytics"
  precedence   = 200
}

################################################################################
# App Clients
################################################################################

resource "aws_cognito_user_pool_client" "clients" {
  for_each = var.app_clients

  name         = "${var.name_prefix}-${each.key}-client"
  user_pool_id = aws_cognito_user_pool.main.id

  # Client configuration
  generate_secret                      = each.value.generate_secret
  prevent_user_existence_errors        = "ENABLED"
  enable_token_revocation              = true
  enable_propagate_additional_user_context_data = false

  # Token validity
  access_token_validity  = each.value.access_token_validity
  id_token_validity      = each.value.id_token_validity
  refresh_token_validity = each.value.refresh_token_validity

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  # OAuth configuration
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_flows                  = each.value.oauth_flows
  allowed_oauth_scopes = concat(
    each.value.oauth_scopes,
    [for scope in each.value.api_scopes : "marketing-api/${scope}"]
  )

  callback_urls = each.value.callback_urls
  logout_urls   = each.value.logout_urls

  supported_identity_providers = ["COGNITO"]

  # Auth flows
  explicit_auth_flows = each.value.explicit_auth_flows

  # Read and write attributes
  read_attributes = [
    "email",
    "email_verified",
    "name",
    "given_name",
    "family_name",
    "phone_number",
    "phone_number_verified",
    "custom:organization_id",
    "custom:organization_name",
    "custom:user_role",
    "custom:subscription_tier",
    "custom:marketing_consent",
    "custom:timezone"
  ]

  write_attributes = [
    "email",
    "name",
    "given_name",
    "family_name",
    "phone_number",
    "custom:organization_id",
    "custom:organization_name",
    "custom:user_role",
    "custom:subscription_tier",
    "custom:marketing_consent",
    "custom:timezone"
  ]

  depends_on = [aws_cognito_resource_server.marketing_api]
}

################################################################################
# Lambda Triggers (optional - placeholders for custom auth flows)
################################################################################

# Pre-signup trigger for custom validation
# resource "aws_cognito_user_pool" "lambda_config" {
#   lambda_config {
#     pre_sign_up                    = var.pre_signup_lambda_arn
#     post_confirmation              = var.post_confirmation_lambda_arn
#     pre_authentication             = var.pre_authentication_lambda_arn
#     post_authentication            = var.post_authentication_lambda_arn
#     custom_message                 = var.custom_message_lambda_arn
#     pre_token_generation           = var.pre_token_generation_lambda_arn
#     user_migration                 = var.user_migration_lambda_arn
#   }
# }
