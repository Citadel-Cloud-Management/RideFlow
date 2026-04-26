################################################################################
# Cognito Auth Module - Outputs
# Marketing SaaS Platform
################################################################################

output "user_pool_id" {
  description = "The ID of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.id
}

output "user_pool_arn" {
  description = "The ARN of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.arn
}

output "user_pool_endpoint" {
  description = "The endpoint URL of the Cognito User Pool"
  value       = aws_cognito_user_pool.main.endpoint
}

output "app_client_ids" {
  description = "Map of app client names to their IDs"
  value = {
    for key, client in aws_cognito_user_pool_client.clients : key => client.id
  }
}

output "app_client_secrets" {
  description = "Map of app client names to their secrets (sensitive)"
  value = {
    for key, client in aws_cognito_user_pool_client.clients : key => client.client_secret
  }
  sensitive = true
}

output "domain" {
  description = "The Cognito User Pool domain"
  value       = aws_cognito_user_pool_domain.main.domain
}

output "domain_cloudfront_distribution_arn" {
  description = "The CloudFront distribution ARN for the user pool domain"
  value       = aws_cognito_user_pool_domain.main.cloudfront_distribution_arn
}

output "domain_s3_bucket" {
  description = "The S3 bucket for the user pool domain"
  value       = aws_cognito_user_pool_domain.main.s3_bucket
}

output "resource_server_identifier" {
  description = "The identifier of the marketing API resource server"
  value       = aws_cognito_resource_server.marketing_api.identifier
}

output "resource_server_scopes" {
  description = "The scopes defined in the marketing API resource server"
  value = [
    for scope in aws_cognito_resource_server.marketing_api.scope : {
      name        = scope.scope_name
      description = scope.scope_description
    }
  ]
}

output "user_groups" {
  description = "Map of user group names to their details"
  value = {
    admin = {
      name       = aws_cognito_user_group.admin.name
      precedence = aws_cognito_user_group.admin.precedence
    }
    manager = {
      name       = aws_cognito_user_group.manager.name
      precedence = aws_cognito_user_group.manager.precedence
    }
    user = {
      name       = aws_cognito_user_group.user.name
      precedence = aws_cognito_user_group.user.precedence
    }
    readonly = {
      name       = aws_cognito_user_group.readonly.name
      precedence = aws_cognito_user_group.readonly.precedence
    }
  }
}

output "oauth_endpoints" {
  description = "OAuth 2.0 endpoints for the Cognito User Pool"
  value = {
    authorization = "https://${aws_cognito_user_pool_domain.main.domain}.auth.${data.aws_region.current.name}.amazoncognito.com/oauth2/authorize"
    token         = "https://${aws_cognito_user_pool_domain.main.domain}.auth.${data.aws_region.current.name}.amazoncognito.com/oauth2/token"
    userinfo      = "https://${aws_cognito_user_pool_domain.main.domain}.auth.${data.aws_region.current.name}.amazoncognito.com/oauth2/userInfo"
    logout        = "https://${aws_cognito_user_pool_domain.main.domain}.auth.${data.aws_region.current.name}.amazoncognito.com/logout"
    jwks          = "https://cognito-idp.${data.aws_region.current.name}.amazonaws.com/${aws_cognito_user_pool.main.id}/.well-known/jwks.json"
  }
}

################################################################################
# Data Sources for Outputs
################################################################################

data "aws_region" "current" {}
