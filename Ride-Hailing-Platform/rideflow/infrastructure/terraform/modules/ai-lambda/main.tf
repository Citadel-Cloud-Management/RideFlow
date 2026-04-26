# ===========================================
# AI Service Lambda Implementation
# Pay-per-use ML inference with true scale-to-zero
# ===========================================

locals {
  cost_tags = merge(var.tags, {
    CostCenter    = "rideflow-ai"
    Environment   = var.environment
    ManagedBy     = "terraform"
    CostOptimized = "true"
    PayPerUse     = "true"
  })
}

# ===========================================
# Lambda Function for AI Predictions
# ===========================================

resource "aws_lambda_function" "ai_prediction" {
  function_name = "rideflow-ai-prediction-${var.environment}"
  role          = aws_iam_role.ai_lambda.arn
  handler       = "index.handler"
  runtime       = "python3.11"
  timeout       = 30
  memory_size   = var.lambda_memory_size

  # Use container image for ML dependencies
  package_type = "Image"
  image_uri    = var.ai_container_image_uri

  # VPC configuration for database access
  vpc_config {
    subnet_ids         = var.private_subnet_ids
    security_group_ids = [aws_security_group.ai_lambda.id]
  }

  environment {
    variables = {
      ENVIRONMENT       = var.environment
      MODEL_BUCKET      = aws_s3_bucket.ml_models.id
      CACHE_ENDPOINT    = var.redis_endpoint
      DATABASE_SECRET   = var.database_secret_arn
      LOG_LEVEL         = var.environment == "prod" ? "INFO" : "DEBUG"
    }
  }

  # Provisioned concurrency for warm starts (optional, cost tradeoff)
  # Reserved for production if cold starts are unacceptable

  tags = local.cost_tags
}

# Provisioned concurrency for production (reduces cold starts)
resource "aws_lambda_provisioned_concurrency_config" "ai_prediction" {
  count                             = var.environment == "prod" && var.enable_provisioned_concurrency ? 1 : 0
  function_name                     = aws_lambda_function.ai_prediction.function_name
  provisioned_concurrent_executions = var.provisioned_concurrency
  qualifier                         = aws_lambda_function.ai_prediction.version
}

# ===========================================
# Lambda for Demand Prediction
# ===========================================

resource "aws_lambda_function" "demand_prediction" {
  function_name = "rideflow-demand-prediction-${var.environment}"
  role          = aws_iam_role.ai_lambda.arn
  handler       = "demand.handler"
  runtime       = "python3.11"
  timeout       = 60
  memory_size   = 1024

  package_type = "Image"
  image_uri    = var.demand_model_image_uri

  vpc_config {
    subnet_ids         = var.private_subnet_ids
    security_group_ids = [aws_security_group.ai_lambda.id]
  }

  environment {
    variables = {
      ENVIRONMENT     = var.environment
      MODEL_BUCKET    = aws_s3_bucket.ml_models.id
      PREDICTION_TYPE = "demand"
    }
  }

  tags = local.cost_tags
}

# ===========================================
# Lambda for Fraud Detection
# ===========================================

resource "aws_lambda_function" "fraud_detection" {
  function_name = "rideflow-fraud-detection-${var.environment}"
  role          = aws_iam_role.ai_lambda.arn
  handler       = "fraud.handler"
  runtime       = "python3.11"
  timeout       = 10  # Fast fraud checks
  memory_size   = 512

  package_type = "Image"
  image_uri    = var.fraud_model_image_uri

  vpc_config {
    subnet_ids         = var.private_subnet_ids
    security_group_ids = [aws_security_group.ai_lambda.id]
  }

  environment {
    variables = {
      ENVIRONMENT     = var.environment
      MODEL_BUCKET    = aws_s3_bucket.ml_models.id
      PREDICTION_TYPE = "fraud"
    }
  }

  tags = local.cost_tags
}

# ===========================================
# API Gateway for Lambda Functions
# ===========================================

resource "aws_apigatewayv2_api" "ai_api" {
  name          = "rideflow-ai-api-${var.environment}"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = var.allowed_origins
    allow_methods = ["POST", "GET", "OPTIONS"]
    allow_headers = ["Content-Type", "Authorization"]
    max_age       = 300
  }

  tags = local.cost_tags
}

resource "aws_apigatewayv2_stage" "ai_api" {
  api_id      = aws_apigatewayv2_api.ai_api.id
  name        = var.environment
  auto_deploy = true

  access_log_settings {
    destination_arn = aws_cloudwatch_log_group.ai_api.arn
    format = jsonencode({
      requestId      = "$context.requestId"
      ip             = "$context.identity.sourceIp"
      requestTime    = "$context.requestTime"
      httpMethod     = "$context.httpMethod"
      routeKey       = "$context.routeKey"
      status         = "$context.status"
      responseLength = "$context.responseLength"
      latency        = "$context.responseLatency"
    })
  }

  default_route_settings {
    throttling_burst_limit = 1000
    throttling_rate_limit  = 500
  }

  tags = local.cost_tags
}

# Lambda integrations
resource "aws_apigatewayv2_integration" "ai_prediction" {
  api_id           = aws_apigatewayv2_api.ai_api.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.ai_prediction.invoke_arn
}

resource "aws_apigatewayv2_route" "ai_prediction" {
  api_id    = aws_apigatewayv2_api.ai_api.id
  route_key = "POST /predict"
  target    = "integrations/${aws_apigatewayv2_integration.ai_prediction.id}"
}

resource "aws_apigatewayv2_integration" "demand_prediction" {
  api_id           = aws_apigatewayv2_api.ai_api.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.demand_prediction.invoke_arn
}

resource "aws_apigatewayv2_route" "demand_prediction" {
  api_id    = aws_apigatewayv2_api.ai_api.id
  route_key = "POST /predict/demand"
  target    = "integrations/${aws_apigatewayv2_integration.demand_prediction.id}"
}

resource "aws_apigatewayv2_integration" "fraud_detection" {
  api_id           = aws_apigatewayv2_api.ai_api.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.fraud_detection.invoke_arn
}

resource "aws_apigatewayv2_route" "fraud_detection" {
  api_id    = aws_apigatewayv2_api.ai_api.id
  route_key = "POST /predict/fraud"
  target    = "integrations/${aws_apigatewayv2_integration.fraud_detection.id}"
}

# Lambda permissions for API Gateway
resource "aws_lambda_permission" "ai_prediction" {
  statement_id  = "AllowAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.ai_prediction.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.ai_api.execution_arn}/*/*"
}

resource "aws_lambda_permission" "demand_prediction" {
  statement_id  = "AllowAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.demand_prediction.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.ai_api.execution_arn}/*/*"
}

resource "aws_lambda_permission" "fraud_detection" {
  statement_id  = "AllowAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.fraud_detection.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.ai_api.execution_arn}/*/*"
}

# ===========================================
# IAM Role for Lambda Functions
# ===========================================

resource "aws_iam_role" "ai_lambda" {
  name = "rideflow-ai-lambda-role-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })

  tags = local.cost_tags
}

resource "aws_iam_role_policy" "ai_lambda" {
  name = "ai-lambda-policy"
  role = aws_iam_role.ai_lambda.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      },
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.ml_models.arn,
          "${aws_s3_bucket.ml_models.arn}/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue"
        ]
        Resource = var.database_secret_arn
      },
      {
        Effect = "Allow"
        Action = [
          "ec2:CreateNetworkInterface",
          "ec2:DescribeNetworkInterfaces",
          "ec2:DeleteNetworkInterface"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "elasticache:DescribeCacheClusters"
        ]
        Resource = "*"
      }
    ]
  })
}

# ===========================================
# Security Group for Lambda
# ===========================================

resource "aws_security_group" "ai_lambda" {
  name        = "rideflow-ai-lambda-sg-${var.environment}"
  description = "Security group for AI Lambda functions"
  vpc_id      = var.vpc_id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = local.cost_tags
}

# ===========================================
# S3 Bucket for ML Models
# ===========================================

resource "aws_s3_bucket" "ml_models" {
  bucket = "rideflow-ml-models-${var.environment}-${var.aws_account_id}"

  tags = local.cost_tags
}

resource "aws_s3_bucket_versioning" "ml_models" {
  bucket = aws_s3_bucket.ml_models.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "ml_models" {
  bucket = aws_s3_bucket.ml_models.id

  rule {
    id     = "archive-old-versions"
    status = "Enabled"

    noncurrent_version_transition {
      noncurrent_days = 30
      storage_class   = "GLACIER"
    }

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "ml_models" {
  bucket = aws_s3_bucket.ml_models.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "aws:kms"
    }
  }
}

# ===========================================
# CloudWatch Log Groups
# ===========================================

resource "aws_cloudwatch_log_group" "ai_api" {
  name              = "/aws/apigateway/rideflow-ai-api-${var.environment}"
  retention_in_days = var.environment == "prod" ? 30 : 7

  tags = local.cost_tags
}

resource "aws_cloudwatch_log_group" "ai_prediction" {
  name              = "/aws/lambda/rideflow-ai-prediction-${var.environment}"
  retention_in_days = var.environment == "prod" ? 14 : 3

  tags = local.cost_tags
}

resource "aws_cloudwatch_log_group" "demand_prediction" {
  name              = "/aws/lambda/rideflow-demand-prediction-${var.environment}"
  retention_in_days = var.environment == "prod" ? 14 : 3

  tags = local.cost_tags
}

resource "aws_cloudwatch_log_group" "fraud_detection" {
  name              = "/aws/lambda/rideflow-fraud-detection-${var.environment}"
  retention_in_days = var.environment == "prod" ? 14 : 3

  tags = local.cost_tags
}
