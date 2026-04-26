################################################################################
# API Gateway Module Outputs
# Marketing SaaS Platform
################################################################################

#------------------------------------------------------------------------------
# API Gateway Core Outputs
#------------------------------------------------------------------------------

output "api_id" {
  description = "ID of the HTTP API Gateway"
  value       = aws_apigatewayv2_api.main.id
}

output "api_arn" {
  description = "ARN of the HTTP API Gateway"
  value       = aws_apigatewayv2_api.main.arn
}

output "api_endpoint" {
  description = "Default endpoint URL of the HTTP API (without stage)"
  value       = aws_apigatewayv2_api.main.api_endpoint
}

output "execution_arn" {
  description = "Execution ARN of the HTTP API"
  value       = aws_apigatewayv2_api.main.execution_arn
}

#------------------------------------------------------------------------------
# Stage Invoke URLs
#------------------------------------------------------------------------------

output "invoke_url" {
  description = "Map of stage names to invoke URLs"
  value = {
    for stage_name, stage in aws_apigatewayv2_stage.stages :
    stage_name => stage.invoke_url
  }
}

output "invoke_url_dev" {
  description = "Invoke URL for the dev stage"
  value       = aws_apigatewayv2_stage.stages["dev"].invoke_url
}

output "invoke_url_staging" {
  description = "Invoke URL for the staging stage"
  value       = aws_apigatewayv2_stage.stages["staging"].invoke_url
}

output "invoke_url_prod" {
  description = "Invoke URL for the prod stage"
  value       = aws_apigatewayv2_stage.stages["prod"].invoke_url
}

#------------------------------------------------------------------------------
# Custom Domain Outputs
#------------------------------------------------------------------------------

output "api_domain" {
  description = "Custom domain name for the API"
  value       = var.custom_domain_name != null ? var.custom_domain_name : null
}

output "domain_target" {
  description = "Target domain name for CNAME/Alias record"
  value = var.custom_domain_name != null ? (
    aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].target_domain_name
  ) : null
}

output "domain_hosted_zone_id" {
  description = "Hosted zone ID for the custom domain"
  value = var.custom_domain_name != null ? (
    aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].hosted_zone_id
  ) : null
}

#------------------------------------------------------------------------------
# Stage ARNs
#------------------------------------------------------------------------------

output "stage_arns" {
  description = "Map of stage names to their ARNs"
  value = {
    for stage_name, stage in aws_apigatewayv2_stage.stages :
    stage_name => stage.arn
  }
}

output "stage_ids" {
  description = "Map of stage names to their IDs"
  value = {
    for stage_name, stage in aws_apigatewayv2_stage.stages :
    stage_name => stage.id
  }
}

#------------------------------------------------------------------------------
# VPC Link Outputs
#------------------------------------------------------------------------------

output "vpc_link_id" {
  description = "ID of the VPC Link for private integrations"
  value       = aws_apigatewayv2_vpc_link.main.id
}

output "vpc_link_arn" {
  description = "ARN of the VPC Link"
  value       = aws_apigatewayv2_vpc_link.main.arn
}

output "vpc_link_security_group_id" {
  description = "Security group ID for the VPC Link"
  value       = aws_security_group.vpc_link.id
}

#------------------------------------------------------------------------------
# Integration Outputs
#------------------------------------------------------------------------------

output "integration_ids" {
  description = "Map of API category to integration ID"
  value = {
    for category, integration in aws_apigatewayv2_integration.service_integrations :
    category => integration.id
  }
}

output "route_ids" {
  description = "Map of API category to route ID"
  value = {
    for category, route in aws_apigatewayv2_route.service_routes :
    category => route.id
  }
}

#------------------------------------------------------------------------------
# Authorizer Outputs
#------------------------------------------------------------------------------

output "authorizer_id" {
  description = "ID of the JWT authorizer"
  value       = var.cognito_user_pool_arn != null ? aws_apigatewayv2_authorizer.jwt[0].id : null
}

#------------------------------------------------------------------------------
# CloudWatch Log Group Outputs
#------------------------------------------------------------------------------

output "log_group_arns" {
  description = "Map of stage names to CloudWatch log group ARNs"
  value = var.enable_access_logging ? {
    for stage_name, log_group in aws_cloudwatch_log_group.api_gateway :
    stage_name => log_group.arn
  } : {}
}

output "log_group_names" {
  description = "Map of stage names to CloudWatch log group names"
  value = var.enable_access_logging ? {
    for stage_name, log_group in aws_cloudwatch_log_group.api_gateway :
    stage_name => log_group.name
  } : {}
}

#------------------------------------------------------------------------------
# Service Endpoint URLs (Convenience Outputs)
#------------------------------------------------------------------------------

output "service_endpoints" {
  description = "Map of service category to full endpoint URLs for prod stage"
  value = {
    for category in var.api_categories :
    category => "${aws_apigatewayv2_stage.stages["prod"].invoke_url}api/v1/${category}"
  }
}

output "service_endpoints_dev" {
  description = "Map of service category to full endpoint URLs for dev stage"
  value = {
    for category in var.api_categories :
    category => "${aws_apigatewayv2_stage.stages["dev"].invoke_url}api/v1/${category}"
  }
}

#------------------------------------------------------------------------------
# Health Check Endpoint
#------------------------------------------------------------------------------

output "health_endpoint" {
  description = "Health check endpoint URL (prod stage)"
  value       = "${aws_apigatewayv2_stage.stages["prod"].invoke_url}health"
}

#------------------------------------------------------------------------------
# IAM Outputs
#------------------------------------------------------------------------------

output "cloudwatch_role_arn" {
  description = "ARN of the IAM role for CloudWatch logging"
  value       = var.enable_access_logging ? aws_iam_role.api_gateway_cloudwatch[0].arn : null
}
