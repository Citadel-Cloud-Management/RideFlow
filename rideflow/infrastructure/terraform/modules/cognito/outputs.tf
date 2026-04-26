# ===========================================
# RideFlow Cognito Module Outputs
# ===========================================

# ===========================================
# USER POOL
# ===========================================

output "user_pool_id" {
  description = "ID of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.id
}

output "user_pool_arn" {
  description = "ARN of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.arn
}

output "user_pool_endpoint" {
  description = "Endpoint of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.endpoint
}

output "user_pool_domain" {
  description = "Domain of the Cognito User Pool"
  value       = aws_cognito_user_pool_domain.main.domain
}

output "user_pool_domain_cloudfront" {
  description = "CloudFront distribution for the User Pool domain"
  value       = aws_cognito_user_pool_domain.main.cloudfront_distribution_arn
}

# ===========================================
# APP CLIENTS
# ===========================================

output "rider_app_client_id" {
  description = "Client ID for the rider mobile app"
  value       = aws_cognito_user_pool_client.rider_app.id
}

output "driver_app_client_id" {
  description = "Client ID for the driver mobile app"
  value       = aws_cognito_user_pool_client.driver_app.id
}

output "backend_client_id" {
  description = "Client ID for the backend service"
  value       = aws_cognito_user_pool_client.backend.id
}

output "backend_client_secret" {
  description = "Client secret for the backend service"
  value       = aws_cognito_user_pool_client.backend.client_secret
  sensitive   = true
}

output "admin_dashboard_client_id" {
  description = "Client ID for the admin dashboard"
  value       = aws_cognito_user_pool_client.admin_dashboard.id
}

output "admin_dashboard_client_secret" {
  description = "Client secret for the admin dashboard"
  value       = aws_cognito_user_pool_client.admin_dashboard.client_secret
  sensitive   = true
}

# ===========================================
# IDENTITY POOL
# ===========================================

output "identity_pool_id" {
  description = "ID of the Cognito Identity Pool"
  value       = aws_cognito_identity_pool.main.id
}

output "identity_pool_arn" {
  description = "ARN of the Cognito Identity Pool"
  value       = aws_cognito_identity_pool.main.arn
}

# ===========================================
# IAM ROLES
# ===========================================

output "authenticated_role_arn" {
  description = "ARN of the IAM role for authenticated users"
  value       = aws_iam_role.authenticated.arn
}

output "unauthenticated_role_arn" {
  description = "ARN of the IAM role for unauthenticated users"
  value       = aws_iam_role.unauthenticated.arn
}

# ===========================================
# RESOURCE SERVER
# ===========================================

output "resource_server_identifier" {
  description = "Identifier of the API resource server"
  value       = aws_cognito_resource_server.api.identifier
}

output "resource_server_scopes" {
  description = "Available OAuth scopes"
  value = [
    for scope in aws_cognito_resource_server.api.scope : {
      name        = scope.scope_name
      description = scope.scope_description
    }
  ]
}

# ===========================================
# GROUPS
# ===========================================

output "user_groups" {
  description = "Map of Cognito user groups"
  value = {
    riders  = aws_cognito_user_group.riders.name
    drivers = aws_cognito_user_group.drivers.name
    admins  = aws_cognito_user_group.admins.name
    support = aws_cognito_user_group.support.name
  }
}

# ===========================================
# HOSTED UI
# ===========================================

output "hosted_ui_url" {
  description = "URL for the Cognito hosted UI login"
  value       = "https://${aws_cognito_user_pool_domain.main.domain}.auth.${data.aws_region.current.name}.amazoncognito.com"
}

# ===========================================
# JWKS
# ===========================================

output "jwks_uri" {
  description = "JWKS URI for token validation"
  value       = "https://cognito-idp.${data.aws_region.current.name}.amazonaws.com/${aws_cognito_user_pool.main.id}/.well-known/jwks.json"
}

output "issuer" {
  description = "Token issuer URL"
  value       = "https://cognito-idp.${data.aws_region.current.name}.amazonaws.com/${aws_cognito_user_pool.main.id}"
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_region" "current" {}
