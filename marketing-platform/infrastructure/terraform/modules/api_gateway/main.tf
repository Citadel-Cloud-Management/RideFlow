################################################################################
# API Gateway HTTP API Module
# Marketing SaaS Platform - Multi-Service API Gateway
################################################################################

locals {
  api_categories = toset(var.api_categories)
  stages         = ["dev", "staging", "prod"]
}

################################################################################
# HTTP API
################################################################################

resource "aws_apigatewayv2_api" "main" {
  name          = "${var.name_prefix}-http-api"
  protocol_type = "HTTP"
  description   = "Marketing SaaS Platform API Gateway"

  cors_configuration {
    allow_credentials = var.cors_allow_credentials
    allow_headers     = var.cors_allow_headers
    allow_methods     = var.cors_allow_methods
    allow_origins     = var.cors_allow_origins
    expose_headers    = var.cors_expose_headers
    max_age           = var.cors_max_age
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-http-api"
  })
}

################################################################################
# VPC Link for Private Integration with EKS
################################################################################

resource "aws_apigatewayv2_vpc_link" "main" {
  name               = "${var.name_prefix}-vpc-link"
  security_group_ids = [aws_security_group.vpc_link.id]
  subnet_ids         = var.vpc_link_subnets

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-vpc-link"
  })
}

resource "aws_security_group" "vpc_link" {
  name        = "${var.name_prefix}-vpc-link-sg"
  description = "Security group for API Gateway VPC Link"
  vpc_id      = var.vpc_id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
    description = "Allow all outbound traffic"
  }

  tags = merge(var.tags, {
    Name = "${var.name_prefix}-vpc-link-sg"
  })
}

################################################################################
# CloudWatch Log Groups for Access Logging
################################################################################

resource "aws_cloudwatch_log_group" "api_gateway" {
  for_each = var.enable_access_logging ? toset(local.stages) : toset([])

  name              = "/aws/api-gateway/${var.name_prefix}/${each.value}"
  retention_in_days = var.log_retention_days

  tags = merge(var.tags, {
    Name  = "${var.name_prefix}-api-logs-${each.value}"
    Stage = each.value
  })
}

################################################################################
# JWT Authorizer (Cognito Integration)
################################################################################

resource "aws_apigatewayv2_authorizer" "jwt" {
  count = var.cognito_user_pool_arn != null ? 1 : 0

  api_id           = aws_apigatewayv2_api.main.id
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]
  name             = "${var.name_prefix}-jwt-authorizer"

  jwt_configuration {
    audience = var.cognito_app_client_ids
    issuer   = var.cognito_user_pool_endpoint
  }
}

################################################################################
# API Stages
################################################################################

resource "aws_apigatewayv2_stage" "stages" {
  for_each = toset(local.stages)

  api_id      = aws_apigatewayv2_api.main.id
  name        = each.value
  auto_deploy = each.value == "dev" ? true : false
  description = "Marketing Platform API - ${title(each.value)} Stage"

  dynamic "access_log_settings" {
    for_each = var.enable_access_logging ? [1] : []
    content {
      destination_arn = aws_cloudwatch_log_group.api_gateway[each.value].arn
      format = jsonencode({
        requestId         = "$context.requestId"
        requestTime       = "$context.requestTime"
        httpMethod        = "$context.httpMethod"
        routeKey          = "$context.routeKey"
        status            = "$context.status"
        protocol          = "$context.protocol"
        responseLength    = "$context.responseLength"
        integrationError  = "$context.integrationErrorMessage"
        errorMessage      = "$context.error.message"
        sourceIp          = "$context.identity.sourceIp"
        userAgent         = "$context.identity.userAgent"
        integrationLatency = "$context.integrationLatency"
        responseLatency   = "$context.responseLatency"
        path              = "$context.path"
        stage             = "$context.stage"
        authorizerError   = "$context.authorizer.error"
        cognitoSub        = "$context.authorizer.claims.sub"
      })
    }
  }

  default_route_settings {
    detailed_metrics_enabled = each.value == "prod" ? true : false
    throttling_burst_limit   = var.throttle_burst_limit
    throttling_rate_limit    = var.throttle_rate_limit
  }

  stage_variables = {
    environment      = each.value
    eks_endpoint     = var.eks_cluster_endpoint
    log_level        = each.value == "prod" ? "ERROR" : "INFO"
  }

  tags = merge(var.tags, {
    Name  = "${var.name_prefix}-stage-${each.value}"
    Stage = each.value
  })

  lifecycle {
    create_before_destroy = true
  }
}

################################################################################
# Service Integrations - Private Integration via VPC Link
################################################################################

resource "aws_apigatewayv2_integration" "service_integrations" {
  for_each = local.api_categories

  api_id           = aws_apigatewayv2_api.main.id
  integration_type = "HTTP_PROXY"
  integration_uri  = "${var.eks_cluster_endpoint}/api/v1/${each.value}"

  integration_method = "ANY"
  connection_type    = "VPC_LINK"
  connection_id      = aws_apigatewayv2_vpc_link.main.id

  payload_format_version = "1.0"
  timeout_milliseconds   = var.integration_timeout_ms

  request_parameters = {
    "overwrite:header.X-Forwarded-For"    = "$context.identity.sourceIp"
    "overwrite:header.X-Request-Id"       = "$context.requestId"
    "overwrite:header.X-Stage"            = "$context.stage"
    "overwrite:header.X-Api-Category"     = each.value
  }
}

################################################################################
# Routes - Per Service Category
################################################################################

resource "aws_apigatewayv2_route" "service_routes" {
  for_each = local.api_categories

  api_id    = aws_apigatewayv2_api.main.id
  route_key = "ANY /api/v1/${each.value}/{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.service_integrations[each.value].id}"

  authorization_type = var.cognito_user_pool_arn != null ? "JWT" : "NONE"
  authorizer_id      = var.cognito_user_pool_arn != null ? aws_apigatewayv2_authorizer.jwt[0].id : null

  api_key_required = var.require_api_key
}

# Root route for each service (without proxy)
resource "aws_apigatewayv2_route" "service_root_routes" {
  for_each = local.api_categories

  api_id    = aws_apigatewayv2_api.main.id
  route_key = "ANY /api/v1/${each.value}"
  target    = "integrations/${aws_apigatewayv2_integration.service_integrations[each.value].id}"

  authorization_type = var.cognito_user_pool_arn != null ? "JWT" : "NONE"
  authorizer_id      = var.cognito_user_pool_arn != null ? aws_apigatewayv2_authorizer.jwt[0].id : null

  api_key_required = var.require_api_key
}

################################################################################
# Health Check Route (Unauthenticated)
################################################################################

resource "aws_apigatewayv2_integration" "health" {
  api_id           = aws_apigatewayv2_api.main.id
  integration_type = "HTTP_PROXY"
  integration_uri  = "${var.eks_cluster_endpoint}/health"

  integration_method = "GET"
  connection_type    = "VPC_LINK"
  connection_id      = aws_apigatewayv2_vpc_link.main.id

  payload_format_version = "1.0"
  timeout_milliseconds   = 5000
}

resource "aws_apigatewayv2_route" "health" {
  api_id    = aws_apigatewayv2_api.main.id
  route_key = "GET /health"
  target    = "integrations/${aws_apigatewayv2_integration.health.id}"

  authorization_type = "NONE"
}

################################################################################
# Custom Domain Configuration
################################################################################

resource "aws_apigatewayv2_domain_name" "main" {
  count = var.custom_domain_name != null ? 1 : 0

  domain_name = var.custom_domain_name

  domain_name_configuration {
    certificate_arn = var.certificate_arn
    endpoint_type   = "REGIONAL"
    security_policy = "TLS_1_2"
  }

  mutual_tls_authentication {
    truststore_uri     = var.mtls_truststore_uri
    truststore_version = var.mtls_truststore_version
  }

  tags = merge(var.tags, {
    Name = var.custom_domain_name
  })
}

resource "aws_apigatewayv2_api_mapping" "stage_mappings" {
  for_each = var.custom_domain_name != null ? toset(local.stages) : toset([])

  api_id          = aws_apigatewayv2_api.main.id
  domain_name     = aws_apigatewayv2_domain_name.main[0].id
  stage           = aws_apigatewayv2_stage.stages[each.value].id
  api_mapping_key = each.value == "prod" ? "" : each.value
}

################################################################################
# Route53 Record for Custom Domain
################################################################################

resource "aws_route53_record" "api" {
  count = var.custom_domain_name != null && var.route53_zone_id != null ? 1 : 0

  zone_id = var.route53_zone_id
  name    = var.custom_domain_name
  type    = "A"

  alias {
    name                   = aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].target_domain_name
    zone_id                = aws_apigatewayv2_domain_name.main[0].domain_name_configuration[0].hosted_zone_id
    evaluate_target_health = false
  }
}

################################################################################
# WAF Integration (Optional)
################################################################################

resource "aws_wafv2_web_acl_association" "api_gateway" {
  count = var.waf_web_acl_arn != null ? length(local.stages) : 0

  resource_arn = aws_apigatewayv2_stage.stages[local.stages[count.index]].arn
  web_acl_arn  = var.waf_web_acl_arn
}

################################################################################
# IAM Role for CloudWatch Logging
################################################################################

resource "aws_iam_role" "api_gateway_cloudwatch" {
  count = var.enable_access_logging ? 1 : 0

  name = "${var.name_prefix}-api-gateway-cloudwatch-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "apigateway.amazonaws.com"
        }
      }
    ]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "api_gateway_cloudwatch" {
  count = var.enable_access_logging ? 1 : 0

  name = "${var.name_prefix}-api-gateway-cloudwatch-policy"
  role = aws_iam_role.api_gateway_cloudwatch[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:DescribeLogGroups",
          "logs:DescribeLogStreams",
          "logs:PutLogEvents",
          "logs:GetLogEvents",
          "logs:FilterLogEvents"
        ]
        Resource = "*"
      }
    ]
  })
}

resource "aws_api_gateway_account" "main" {
  count = var.enable_access_logging ? 1 : 0

  cloudwatch_role_arn = aws_iam_role.api_gateway_cloudwatch[0].arn
}
