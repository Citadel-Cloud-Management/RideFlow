# ===========================================
# RideFlow Cognito Module
# AWS Cognito User Pools, Identity Pools, App Clients
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "cognito"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# COGNITO USER POOL
# ===========================================

resource "aws_cognito_user_pool" "main" {
  name = "${var.resource_prefix}-users"

  # Username configuration
  username_attributes      = ["email", "phone_number"]
  auto_verified_attributes = ["email"]

  # Account recovery
  account_recovery_setting {
    recovery_mechanism {
      name     = "verified_email"
      priority = 1
    }
    recovery_mechanism {
      name     = "verified_phone_number"
      priority = 2
    }
  }

  # Password policy
  password_policy {
    minimum_length                   = var.password_minimum_length
    require_lowercase                = true
    require_uppercase                = true
    require_numbers                  = true
    require_symbols                  = var.password_require_symbols
    temporary_password_validity_days = 7
  }

  # MFA configuration
  mfa_configuration = var.mfa_configuration

  software_token_mfa_configuration {
    enabled = var.mfa_configuration != "OFF"
  }

  # User attribute verification
  user_attribute_update_settings {
    attributes_require_verification_before_update = ["email", "phone_number"]
  }

  # Schema attributes
  schema {
    name                     = "email"
    attribute_data_type      = "String"
    mutable                  = true
    required                 = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 5
      max_length = 256
    }
  }

  schema {
    name                     = "phone_number"
    attribute_data_type      = "String"
    mutable                  = true
    required                 = false
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 10
      max_length = 20
    }
  }

  schema {
    name                     = "name"
    attribute_data_type      = "String"
    mutable                  = true
    required                 = true
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 256
    }
  }

  # Custom attributes
  schema {
    name                     = "user_type"
    attribute_data_type      = "String"
    mutable                  = true
    required                 = false
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 1
      max_length = 20
    }
  }

  schema {
    name                     = "driver_id"
    attribute_data_type      = "String"
    mutable                  = true
    required                 = false
    developer_only_attribute = false

    string_attribute_constraints {
      min_length = 0
      max_length = 50
    }
  }

  # Email configuration
  email_configuration {
    email_sending_account  = var.ses_email_identity != "" ? "DEVELOPER" : "COGNITO_DEFAULT"
    source_arn             = var.ses_email_identity
    from_email_address     = var.from_email_address
    reply_to_email_address = var.reply_to_email_address
  }

  # Email verification message
  verification_message_template {
    default_email_option = "CONFIRM_WITH_CODE"
    email_subject        = "Your RideFlow verification code"
    email_message        = "Your verification code is {####}. This code expires in 24 hours."
    sms_message          = "Your RideFlow verification code is {####}"
  }

  # Device tracking
  device_configuration {
    challenge_required_on_new_device      = true
    device_only_remembered_on_user_prompt = true
  }

  # Advanced security
  user_pool_add_ons {
    advanced_security_mode = var.environment == "prod" ? "ENFORCED" : "AUDIT"
  }

  # Lambda triggers
  dynamic "lambda_config" {
    for_each = var.enable_lambda_triggers ? [1] : []
    content {
      pre_sign_up                    = var.lambda_pre_sign_up_arn
      post_confirmation              = var.lambda_post_confirmation_arn
      pre_authentication             = var.lambda_pre_authentication_arn
      post_authentication            = var.lambda_post_authentication_arn
      custom_message                 = var.lambda_custom_message_arn
      define_auth_challenge          = var.lambda_define_auth_challenge_arn
      create_auth_challenge          = var.lambda_create_auth_challenge_arn
      verify_auth_challenge_response = var.lambda_verify_auth_challenge_arn
      pre_token_generation           = var.lambda_pre_token_generation_arn
      user_migration                 = var.lambda_user_migration_arn
    }
  }

  # Admin user creation
  admin_create_user_config {
    allow_admin_create_user_only = false

    invite_message_template {
      email_subject = "Welcome to RideFlow"
      email_message = "Your username is {username} and temporary password is {####}. Please login and change your password."
      sms_message   = "Your RideFlow username is {username} and temporary password is {####}."
    }
  }

  # Deletion protection
  deletion_protection = var.environment == "prod" ? "ACTIVE" : "INACTIVE"

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-users"
  })
}

# ===========================================
# USER POOL DOMAIN
# ===========================================

resource "aws_cognito_user_pool_domain" "main" {
  domain          = var.custom_domain != "" ? var.custom_domain : "${var.resource_prefix}-auth"
  user_pool_id    = aws_cognito_user_pool.main.id
  certificate_arn = var.custom_domain != "" ? var.custom_domain_certificate_arn : null
}

# ===========================================
# USER POOL GROUPS
# ===========================================

resource "aws_cognito_user_group" "riders" {
  name         = "riders"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Rider users"
  precedence   = 10
  role_arn     = var.rider_role_arn
}

resource "aws_cognito_user_group" "drivers" {
  name         = "drivers"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Driver users"
  precedence   = 10
  role_arn     = var.driver_role_arn
}

resource "aws_cognito_user_group" "admins" {
  name         = "admins"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Admin users"
  precedence   = 1
  role_arn     = var.admin_role_arn
}

resource "aws_cognito_user_group" "support" {
  name         = "support"
  user_pool_id = aws_cognito_user_pool.main.id
  description  = "Support staff"
  precedence   = 5
  role_arn     = var.support_role_arn
}

# ===========================================
# RESOURCE SERVER (API Scopes)
# ===========================================

resource "aws_cognito_resource_server" "api" {
  identifier   = "https://api.${var.domain_name}"
  name         = "RideFlow API"
  user_pool_id = aws_cognito_user_pool.main.id

  scope {
    scope_name        = "ride.read"
    scope_description = "Read ride information"
  }

  scope {
    scope_name        = "ride.write"
    scope_description = "Create and update rides"
  }

  scope {
    scope_name        = "driver.read"
    scope_description = "Read driver information"
  }

  scope {
    scope_name        = "driver.write"
    scope_description = "Update driver information"
  }

  scope {
    scope_name        = "payment.read"
    scope_description = "Read payment information"
  }

  scope {
    scope_name        = "payment.write"
    scope_description = "Process payments"
  }

  scope {
    scope_name        = "admin"
    scope_description = "Administrative access"
  }
}

# ===========================================
# APP CLIENTS
# ===========================================

# Mobile App Client (Rider)
resource "aws_cognito_user_pool_client" "rider_app" {
  name         = "${var.resource_prefix}-rider-app"
  user_pool_id = aws_cognito_user_pool.main.id

  generate_secret                      = false  # Public client for mobile
  refresh_token_validity               = 30
  access_token_validity                = 1
  id_token_validity                    = 1
  enable_token_revocation              = true
  prevent_user_existence_errors        = "ENABLED"
  enable_propagate_additional_user_context_data = false

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
    "ALLOW_USER_PASSWORD_AUTH"
  ]

  supported_identity_providers = ["COGNITO"]

  allowed_oauth_flows                  = ["code"]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_scopes = [
    "email",
    "openid",
    "profile",
    "phone",
    "https://api.${var.domain_name}/ride.read",
    "https://api.${var.domain_name}/ride.write",
    "https://api.${var.domain_name}/payment.read",
    "https://api.${var.domain_name}/payment.write"
  ]

  callback_urls = var.rider_app_callback_urls
  logout_urls   = var.rider_app_logout_urls

  read_attributes = [
    "email",
    "email_verified",
    "name",
    "phone_number",
    "phone_number_verified",
    "custom:user_type"
  ]

  write_attributes = [
    "email",
    "name",
    "phone_number",
    "custom:user_type"
  ]

  depends_on = [aws_cognito_resource_server.api]
}

# Mobile App Client (Driver)
resource "aws_cognito_user_pool_client" "driver_app" {
  name         = "${var.resource_prefix}-driver-app"
  user_pool_id = aws_cognito_user_pool.main.id

  generate_secret                      = false
  refresh_token_validity               = 30
  access_token_validity                = 1
  id_token_validity                    = 1
  enable_token_revocation              = true
  prevent_user_existence_errors        = "ENABLED"

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH",
    "ALLOW_USER_PASSWORD_AUTH"
  ]

  supported_identity_providers = ["COGNITO"]

  allowed_oauth_flows                  = ["code"]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_scopes = [
    "email",
    "openid",
    "profile",
    "phone",
    "https://api.${var.domain_name}/ride.read",
    "https://api.${var.domain_name}/ride.write",
    "https://api.${var.domain_name}/driver.read",
    "https://api.${var.domain_name}/driver.write"
  ]

  callback_urls = var.driver_app_callback_urls
  logout_urls   = var.driver_app_logout_urls

  read_attributes = [
    "email",
    "email_verified",
    "name",
    "phone_number",
    "phone_number_verified",
    "custom:user_type",
    "custom:driver_id"
  ]

  write_attributes = [
    "email",
    "name",
    "phone_number",
    "custom:user_type",
    "custom:driver_id"
  ]

  depends_on = [aws_cognito_resource_server.api]
}

# Backend Server Client
resource "aws_cognito_user_pool_client" "backend" {
  name         = "${var.resource_prefix}-backend"
  user_pool_id = aws_cognito_user_pool.main.id

  generate_secret               = true  # Confidential client
  refresh_token_validity        = 30
  access_token_validity         = 1
  id_token_validity             = 1
  enable_token_revocation       = true
  prevent_user_existence_errors = "ENABLED"

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  explicit_auth_flows = [
    "ALLOW_ADMIN_USER_PASSWORD_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH"
  ]

  allowed_oauth_flows                  = ["client_credentials"]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_scopes = [
    "https://api.${var.domain_name}/ride.read",
    "https://api.${var.domain_name}/ride.write",
    "https://api.${var.domain_name}/driver.read",
    "https://api.${var.domain_name}/driver.write",
    "https://api.${var.domain_name}/payment.read",
    "https://api.${var.domain_name}/payment.write",
    "https://api.${var.domain_name}/admin"
  ]

  depends_on = [aws_cognito_resource_server.api]
}

# Admin Dashboard Client
resource "aws_cognito_user_pool_client" "admin_dashboard" {
  name         = "${var.resource_prefix}-admin-dashboard"
  user_pool_id = aws_cognito_user_pool.main.id

  generate_secret               = true
  refresh_token_validity        = 7
  access_token_validity         = 1
  id_token_validity             = 1
  enable_token_revocation       = true
  prevent_user_existence_errors = "ENABLED"

  token_validity_units {
    access_token  = "hours"
    id_token      = "hours"
    refresh_token = "days"
  }

  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH",
    "ALLOW_REFRESH_TOKEN_AUTH"
  ]

  supported_identity_providers = ["COGNITO"]

  allowed_oauth_flows                  = ["code"]
  allowed_oauth_flows_user_pool_client = true
  allowed_oauth_scopes = [
    "email",
    "openid",
    "profile",
    "https://api.${var.domain_name}/admin"
  ]

  callback_urls = var.admin_dashboard_callback_urls
  logout_urls   = var.admin_dashboard_logout_urls

  depends_on = [aws_cognito_resource_server.api]
}

# ===========================================
# COGNITO IDENTITY POOL
# ===========================================

resource "aws_cognito_identity_pool" "main" {
  identity_pool_name               = "${var.resource_prefix}-identity"
  allow_unauthenticated_identities = false
  allow_classic_flow               = false

  cognito_identity_providers {
    client_id               = aws_cognito_user_pool_client.rider_app.id
    provider_name           = aws_cognito_user_pool.main.endpoint
    server_side_token_check = true
  }

  cognito_identity_providers {
    client_id               = aws_cognito_user_pool_client.driver_app.id
    provider_name           = aws_cognito_user_pool.main.endpoint
    server_side_token_check = true
  }

  # Social identity providers (optional)
  dynamic "supported_login_providers" {
    for_each = var.google_client_id != "" ? [1] : []
    content {
      "accounts.google.com" = var.google_client_id
    }
  }

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-identity"
  })
}

# ===========================================
# IDENTITY POOL ROLES
# ===========================================

resource "aws_cognito_identity_pool_roles_attachment" "main" {
  identity_pool_id = aws_cognito_identity_pool.main.id

  roles = {
    authenticated   = aws_iam_role.authenticated.arn
    unauthenticated = aws_iam_role.unauthenticated.arn
  }

  role_mapping {
    identity_provider         = "${aws_cognito_user_pool.main.endpoint}:${aws_cognito_user_pool_client.rider_app.id}"
    ambiguous_role_resolution = "AuthenticatedRole"
    type                      = "Rules"

    mapping_rule {
      claim      = "cognito:groups"
      match_type = "Contains"
      role_arn   = var.rider_role_arn != "" ? var.rider_role_arn : aws_iam_role.authenticated.arn
      value      = "riders"
    }

    mapping_rule {
      claim      = "cognito:groups"
      match_type = "Contains"
      role_arn   = var.driver_role_arn != "" ? var.driver_role_arn : aws_iam_role.authenticated.arn
      value      = "drivers"
    }

    mapping_rule {
      claim      = "cognito:groups"
      match_type = "Contains"
      role_arn   = var.admin_role_arn != "" ? var.admin_role_arn : aws_iam_role.authenticated.arn
      value      = "admins"
    }
  }
}

# ===========================================
# IAM ROLES FOR IDENTITY POOL
# ===========================================

resource "aws_iam_role" "authenticated" {
  name = "${var.resource_prefix}-cognito-authenticated"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Federated = "cognito-identity.amazonaws.com"
      }
      Action = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "cognito-identity.amazonaws.com:aud" = aws_cognito_identity_pool.main.id
        }
        "ForAnyValue:StringLike" = {
          "cognito-identity.amazonaws.com:amr" = "authenticated"
        }
      }
    }]
  })

  tags = local.default_tags
}

resource "aws_iam_role_policy" "authenticated" {
  name = "${var.resource_prefix}-cognito-authenticated-policy"
  role = aws_iam_role.authenticated.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "mobileanalytics:PutEvents",
          "cognito-sync:*",
          "cognito-identity:*"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "execute-api:Invoke"
        ]
        Resource = var.api_gateway_arn != "" ? "${var.api_gateway_arn}/*" : "*"
      }
    ]
  })
}

resource "aws_iam_role" "unauthenticated" {
  name = "${var.resource_prefix}-cognito-unauthenticated"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Federated = "cognito-identity.amazonaws.com"
      }
      Action = "sts:AssumeRoleWithWebIdentity"
      Condition = {
        StringEquals = {
          "cognito-identity.amazonaws.com:aud" = aws_cognito_identity_pool.main.id
        }
        "ForAnyValue:StringLike" = {
          "cognito-identity.amazonaws.com:amr" = "unauthenticated"
        }
      }
    }]
  })

  tags = local.default_tags
}

resource "aws_iam_role_policy" "unauthenticated" {
  name = "${var.resource_prefix}-cognito-unauthenticated-policy"
  role = aws_iam_role.unauthenticated.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "mobileanalytics:PutEvents",
          "cognito-sync:*"
        ]
        Resource = "*"
      }
    ]
  })
}
