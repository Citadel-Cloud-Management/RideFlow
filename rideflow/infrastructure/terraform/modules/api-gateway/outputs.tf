# ===========================================
# RideFlow API Gateway Module Outputs
# ===========================================

# ===========================================
# API
# ===========================================

output "api_id" {
  description = "ID of the API Gateway"
  value       = aws_apigatewayv2_api.main.id
}

output "api_arn" {
  description = "ARN of the API Gateway"
  value       = aws_apigatewayv2_api.main.arn
}

output "api_endpoint" {
  description = "Default endpoint URL of the API Gateway"
  value       = aws_apigatewayv2_api.main.api_endpoint
}

output "api_execution_arn" {
  description = "Execution ARN of the API Gateway"
  value       = aws_apigatewayv2_api.main.execution_arn
}

# ===========================================
# STAGE
# ===========================================

output "stage_id" {
  description = "ID of the API Gateway stage"
  value       = aws_apigatewayv2_stage.main.id
}

output "stage_arn" {
  description = "ARN of the API Gateway stage"
  value       = aws_apigatewayv2_stage.main.arn
}

output "invoke_url" {
  description = "Invoke URL for the API Gateway stage"
  value       = aws_apigatewayv2_stage.main.invoke_url
}

# ===========================================
# CUSTOM DOMAIN
# ===========================================

output "custom_domain_name" {
  description = "Custom domain name for the API"
  value       = try(aws_apigatewayv2_domain_name.main[0].domain_name, "")
}

output "custom_domain_target" {
  description = "Target domain name for the custom domain (for DNS)"
  value       = try(aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].target_domain_name, "")
}

output "custom_domain_zone_id" {
  description = "Hosted zone ID for the custom domain (for Route 53 alias)"
  value       = try(aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].hosted_zone_id, "")
}

output "api_url" {
  description = "Full API URL (custom domain if configured, otherwise default)"
  value       = var.custom_domain != "" ? "https://${var.custom_domain}${var.api_mapping_key != "" ? "/${var.api_mapping_key}" : ""}" : aws_apigatewayv2_stage.main.invoke_url
}

# ===========================================
# AUTHORIZERS
# ===========================================

output "jwt_authorizer_id" {
  description = "ID of the JWT authorizer"
  value       = try(aws_apigatewayv2_authorizer.jwt[0].id, "")
}

output "lambda_authorizer_id" {
  description = "ID of the Lambda authorizer"
  value       = try(aws_apigatewayv2_authorizer.lambda[0].id, "")
}

# ===========================================
# VPC LINK
# ===========================================

output "vpc_link_id" {
  description = "ID of the VPC Link"
  value       = try(aws_apigatewayv2_vpc_link.main[0].id, "")
}

output "vpc_link_arn" {
  description = "ARN of the VPC Link"
  value       = try(aws_apigatewayv2_vpc_link.main[0].arn, "")
}

# ===========================================
# API KEY
# ===========================================

output "api_key_id" {
  description = "ID of the API key"
  value       = try(aws_api_gateway_api_key.main[0].id, "")
}

output "api_key_value" {
  description = "Value of the API key"
  value       = try(aws_api_gateway_api_key.main[0].value, "")
  sensitive   = true
}

# ===========================================
# CLOUDWATCH
# ===========================================

output "log_group_name" {
  description = "Name of the CloudWatch log group"
  value       = aws_cloudwatch_log_group.api_gateway.name
}

output "log_group_arn" {
  description = "ARN of the CloudWatch log group"
  value       = aws_cloudwatch_log_group.api_gateway.arn
}

# ===========================================
# INTEGRATION IDS
# ===========================================

output "lambda_integration_ids" {
  description = "Map of Lambda integration IDs"
  value = {
    for name, integration in aws_apigatewayv2_integration.lambda : name => integration.id
  }
}

output "http_integration_ids" {
  description = "Map of HTTP integration IDs"
  value = {
    for name, integration in aws_apigatewayv2_integration.http : name => integration.id
  }
}

# ===========================================
# ROUTE IDS
# ===========================================

output "lambda_route_ids" {
  description = "Map of Lambda route IDs"
  value = {
    for name, route in aws_apigatewayv2_route.lambda : name => route.id
  }
}

output "http_route_ids" {
  description = "Map of HTTP route IDs"
  value = {
    for name, route in aws_apigatewayv2_route.http : name => route.id
  }
}
