# ===========================================
# RideFlow API Gateway Module
# AWS API Gateway (HTTP API v2 and REST API)
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "api-gateway"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# HTTP API (API Gateway v2)
# ===========================================

resource "aws_apigatewayv2_api" "main" {
  name          = "${var.resource_prefix}-api"
  protocol_type = "HTTP"
  description   = "RideFlow HTTP API for ${var.environment}"

  cors_configuration {
    allow_origins     = var.cors_allow_origins
    allow_methods     = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
    allow_headers     = ["Content-Type", "Authorization", "X-Amz-Date", "X-Api-Key", "X-Amz-Security-Token", "X-Request-Id"]
    expose_headers    = ["X-Request-Id", "X-Correlation-Id"]
    allow_credentials = true
    max_age           = 3600
  }

  disable_execute_api_endpoint = var.custom_domain != ""

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-api"
  })
}

# ===========================================
# API STAGES
# ===========================================

resource "aws_apigatewayv2_stage" "main" {
  api_id      = aws_apigatewayv2_api.main.id
  name        = var.environment
  auto_deploy = true

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.api_gateway.arn
    format = jsonencode({
      requestId        = "$context.requestId"
      ip               = "$context.identity.sourceIp"
      requestTime      = "$context.requestTime"
      httpMethod       = "$context.httpMethod"
      routeKey         = "$context.routeKey"
      status           = "$context.status"
      protocol         = "$context.protocol"
      responseLength   = "$context.responseLength"
      responseLatency  = "$context.responseLatency"
      integrationError = "$context.integrationErrorMessage"
      userAgent        = "$context.identity.userAgent"
      errorMessage     = "$context.error.message"
      authorizerError  = "$context.authorizer.error"
    })
  }

  default_route_settings {
    detailed_metrics_enabled = true
    throttling_burst_limit   = var.throttle_burst_limit
    throttling_rate_limit    = var.throttle_rate_limit
  }

  stage_variables = {
    environment = var.environment
  }

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-stage-${var.environment}"
  })
}

# ===========================================
# CLOUDWATCH LOG GROUP
# ===========================================

resource "aws_cloudwatch_log_group" "api_gateway" {
  name              = "/aws/apigateway/${var.resource_prefix}-api"
  retention_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-api-logs"
  })
}

# ===========================================
# JWT AUTHORIZER (Cognito)
# ===========================================

resource "aws_apigatewayv2_authorizer" "jwt" {
  count = var.cognito_user_pool_arn != "" ? 1 : 0

  api_id           = aws_apigatewayv2_api.main.id
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]
  name             = "${var.resource_prefix}-jwt-authorizer"

  jwt_configuration {
    audience = var.cognito_client_ids
    issuer   = var.cognito_issuer
  }
}

# ===========================================
# LAMBDA AUTHORIZER (Custom)
# ===========================================

resource "aws_apigatewayv2_authorizer" "lambda" {
  count = var.lambda_authorizer_arn != "" ? 1 : 0

  api_id                            = aws_apigatewayv2_api.main.id
  authorizer_type                   = "REQUEST"
  authorizer_uri                    = var.lambda_authorizer_arn
  authorizer_payload_format_version = "2.0"
  enable_simple_responses           = true
  identity_sources                  = ["$request.header.Authorization"]
  name                              = "${var.resource_prefix}-lambda-authorizer"
  authorizer_result_ttl_in_seconds  = 300
}

# ===========================================
# VPC LINK (for private integrations)
# ===========================================

resource "aws_apigatewayv2_vpc_link" "main" {
  count = length(var.vpc_link_subnet_ids) > 0 ? 1 : 0

  name               = "${var.resource_prefix}-vpc-link"
  security_group_ids = var.vpc_link_security_group_ids
  subnet_ids         = var.vpc_link_subnet_ids

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-vpc-link"
  })
}

# ===========================================
# INTEGRATIONS
# ===========================================

# Lambda Integration
resource "aws_apigatewayv2_integration" "lambda" {
  for_each = var.lambda_integrations

  api_id                 = aws_apigatewayv2_api.main.id
  integration_type       = "AWS_PROXY"
  integration_uri        = each.value.function_arn
  integration_method     = "POST"
  payload_format_version = "2.0"
  timeout_milliseconds   = each.value.timeout_ms

  description = each.value.description
}

# HTTP/ALB Integration (for microservices)
resource "aws_apigatewayv2_integration" "http" {
  for_each = var.http_integrations

  api_id             = aws_apigatewayv2_api.main.id
  integration_type   = "HTTP_PROXY"
  integration_uri    = each.value.endpoint_url
  integration_method = each.value.method
  connection_type    = each.value.use_vpc_link ? "VPC_LINK" : "INTERNET"
  connection_id      = each.value.use_vpc_link && length(aws_apigatewayv2_vpc_link.main) > 0 ? aws_apigatewayv2_vpc_link.main[0].id : null

  timeout_milliseconds = each.value.timeout_ms

  description = each.value.description
}

# ===========================================
# ROUTES
# ===========================================

# Lambda Routes
resource "aws_apigatewayv2_route" "lambda" {
  for_each = var.lambda_integrations

  api_id    = aws_apigatewayv2_api.main.id
  route_key = each.value.route_key

  target             = "integrations/${aws_apigatewayv2_integration.lambda[each.key].id}"
  authorization_type = each.value.auth_type
  authorizer_id      = each.value.auth_type == "JWT" && length(aws_apigatewayv2_authorizer.jwt) > 0 ? aws_apigatewayv2_authorizer.jwt[0].id : (
                       each.value.auth_type == "CUSTOM" && length(aws_apigatewayv2_authorizer.lambda) > 0 ? aws_apigatewayv2_authorizer.lambda[0].id : null)

  authorization_scopes = each.value.auth_scopes
}

# HTTP Routes
resource "aws_apigatewayv2_route" "http" {
  for_each = var.http_integrations

  api_id    = aws_apigatewayv2_api.main.id
  route_key = each.value.route_key

  target             = "integrations/${aws_apigatewayv2_integration.http[each.key].id}"
  authorization_type = each.value.auth_type
  authorizer_id      = each.value.auth_type == "JWT" && length(aws_apigatewayv2_authorizer.jwt) > 0 ? aws_apigatewayv2_authorizer.jwt[0].id : (
                       each.value.auth_type == "CUSTOM" && length(aws_apigatewayv2_authorizer.lambda) > 0 ? aws_apigatewayv2_authorizer.lambda[0].id : null)

  authorization_scopes = each.value.auth_scopes
}

# ===========================================
# LAMBDA PERMISSIONS
# ===========================================

resource "aws_lambda_permission" "api_gateway" {
  for_each = var.lambda_integrations

  statement_id  = "AllowAPIGatewayInvoke-${each.key}"
  action        = "lambda:InvokeFunction"
  function_name = each.value.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.main.execution_arn}/*/*"
}

# ===========================================
# CUSTOM DOMAIN
# ===========================================

resource "aws_apigatewayv2_domain_name" "main" {
  count = var.custom_domain != "" ? 1 : 0

  domain_name = var.custom_domain

  domain_name_configuration {
    certificate_arn = var.certificate_arn
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-domain"
  })
}

resource "aws_apigatewayv2_api_mapping" "main" {
  count = var.custom_domain != "" ? 1 : 0

  api_id      = aws_apigatewayv2_api.main.id
  domain_name = aws_apigatewayv2_domain_name.main[0].id
  stage       = aws_apigatewayv2_stage.main.id

  api_mapping_key = var.api_mapping_key
}

# Route 53 Record (optional)
resource "aws_route53_record" "api" {
  count = var.custom_domain != "" && var.route53_zone_id != "" ? 1 : 0

  zone_id = var.route53_zone_id
  name    = var.custom_domain
  type    = "A"

  alias {
    name                   = aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}

# ===========================================
# API KEY AND USAGE PLAN (for rate limiting)
# ===========================================

resource "aws_api_gateway_api_key" "main" {
  count = var.create_api_key ? 1 : 0

  name        = "${var.resource_prefix}-api-key"
  description = "API key for RideFlow ${var.environment}"
  enabled     = true

  tags = local.default_tags
}

# ===========================================
# CLOUDWATCH ALARMS
# ===========================================

resource "aws_cloudwatch_metric_alarm" "api_5xx_errors" {
  alarm_name          = "${var.resource_prefix}-api-5xx-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "5xx"
  namespace           = "AWS/ApiGateway"
  period              = 300
  statistic           = "Sum"
  threshold           = var.alarm_5xx_threshold
  alarm_description   = "API Gateway 5xx error rate exceeded threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    ApiId = aws_apigatewayv2_api.main.id
    Stage = var.environment
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "api_latency" {
  alarm_name          = "${var.resource_prefix}-api-latency"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "Latency"
  namespace           = "AWS/ApiGateway"
  period              = 300
  extended_statistic  = "p99"
  threshold           = var.alarm_latency_threshold
  alarm_description   = "API Gateway p99 latency exceeded threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    ApiId = aws_apigatewayv2_api.main.id
    Stage = var.environment
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_region" "current" {}
