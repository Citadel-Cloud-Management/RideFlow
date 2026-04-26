# ===========================================
# RideFlow Secrets Rotation Configuration
# AWS Secrets Manager Automated Key Rotation
# Addresses: CRITICAL Finding DATA-002
# ===========================================

# ===========================================
# ARCHIVE LAMBDA SOURCE CODE
# ===========================================

data "archive_file" "database_rotation" {
  count       = var.enable_database_rotation ? 1 : 0
  type        = "zip"
  source_dir  = "${path.module}/lambda/database_rotation"
  output_path = "${path.module}/lambda/database_rotation.zip"
}

data "archive_file" "app_secrets_rotation" {
  count       = var.enable_app_secrets_rotation ? 1 : 0
  type        = "zip"
  source_dir  = "${path.module}/lambda/app_secrets_rotation"
  output_path = "${path.module}/lambda/app_secrets_rotation.zip"
}

data "archive_file" "encryption_key_rotation" {
  count       = var.enable_encryption_key_rotation ? 1 : 0
  type        = "zip"
  source_dir  = "${path.module}/lambda/encryption_key_rotation"
  output_path = "${path.module}/lambda/encryption_key_rotation.zip"
}

data "archive_file" "service_credentials_rotation" {
  count       = var.enable_service_credentials_rotation ? 1 : 0
  type        = "zip"
  source_dir  = "${path.module}/lambda/service_credentials_rotation"
  output_path = "${path.module}/lambda/service_credentials_rotation.zip"
}

# ===========================================
# DATABASE CREDENTIALS ROTATION LAMBDA
# ===========================================

resource "aws_lambda_function" "database_rotation" {
  count = var.enable_database_rotation ? 1 : 0

  function_name = "${var.resource_prefix}-db-secrets-rotation"
  description   = "Lambda function for rotating database credentials"
  role          = aws_iam_role.database_rotation[0].arn

  filename         = data.archive_file.database_rotation[0].output_path
  source_code_hash = data.archive_file.database_rotation[0].output_base64sha256
  handler          = "rotation_handler.lambda_handler"
  runtime          = "python3.11"

  timeout     = 300
  memory_size = 256

  environment {
    variables = {
      SECRETS_MANAGER_ENDPOINT = "https://secretsmanager.${data.aws_region.current.name}.amazonaws.com"
      RDS_ENDPOINT             = var.rds_endpoint
      EXCLUDE_CHARACTERS       = "/@\"'\\"
      ENVIRONMENT              = var.environment
    }
  }

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-db-secrets-rotation"
    Purpose = "Secret rotation for database credentials"
  })
}

# IAM role for database rotation Lambda
resource "aws_iam_role" "database_rotation" {
  count = var.enable_database_rotation ? 1 : 0
  name  = "${var.resource_prefix}-db-rotation-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
      Action = "sts:AssumeRole"
    }]
  })

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-db-rotation-role"
  })
}

# Basic execution role
resource "aws_iam_role_policy_attachment" "database_rotation_basic" {
  count      = var.enable_database_rotation ? 1 : 0
  role       = aws_iam_role.database_rotation[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Secrets Manager and RDS permissions
resource "aws_iam_role_policy" "database_rotation_policy" {
  count = var.enable_database_rotation ? 1 : 0
  name  = "${var.resource_prefix}-db-rotation-policy"
  role  = aws_iam_role.database_rotation[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SecretsManagerAccess"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret",
          "secretsmanager:PutSecretValue",
          "secretsmanager:UpdateSecretVersionStage"
        ]
        Resource = aws_secretsmanager_secret.database.arn
      },
      {
        Sid    = "KMSAccess"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:GenerateDataKey"
        ]
        Resource = local.kms_key_arn
      },
      {
        Sid    = "RDSModifyAccess"
        Effect = "Allow"
        Action = [
          "rds:ModifyDBInstance",
          "rds:DescribeDBInstances"
        ]
        Resource = var.rds_instance_arn != "" ? var.rds_instance_arn : "*"
      },
      {
        Sid    = "RDSConnectAccess"
        Effect = "Allow"
        Action = [
          "rds-db:connect"
        ]
        Resource = "*"
      },
      {
        Sid    = "CreateSecretVersion"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetRandomPassword"
        ]
        Resource = "*"
      }
    ]
  })
}

# Permission for Secrets Manager to invoke the Lambda
resource "aws_lambda_permission" "database_rotation_invoke" {
  count         = var.enable_database_rotation ? 1 : 0
  statement_id  = "AllowSecretsManagerInvocation"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.database_rotation[0].function_name
  principal     = "secretsmanager.amazonaws.com"
  source_arn    = aws_secretsmanager_secret.database.arn
}

# Database credentials rotation configuration
resource "aws_secretsmanager_secret_rotation" "database" {
  count               = var.enable_database_rotation ? 1 : 0
  secret_id           = aws_secretsmanager_secret.database.id
  rotation_lambda_arn = aws_lambda_function.database_rotation[0].arn

  rotation_rules {
    automatically_after_days = var.database_rotation_days
  }

  depends_on = [
    aws_lambda_permission.database_rotation_invoke,
    aws_iam_role_policy.database_rotation_policy
  ]
}

# ===========================================
# APPLICATION SECRETS ROTATION LAMBDA
# ===========================================

resource "aws_lambda_function" "app_secrets_rotation" {
  count = var.enable_app_secrets_rotation ? 1 : 0

  function_name = "${var.resource_prefix}-app-secrets-rotation"
  description   = "Lambda function for rotating application secrets (JWT, API keys, etc.)"
  role          = aws_iam_role.app_secrets_rotation[0].arn

  filename         = data.archive_file.app_secrets_rotation[0].output_path
  source_code_hash = data.archive_file.app_secrets_rotation[0].output_base64sha256
  handler          = "rotation_handler.lambda_handler"
  runtime          = "python3.11"

  timeout     = 120
  memory_size = 128

  environment {
    variables = {
      SECRETS_MANAGER_ENDPOINT = "https://secretsmanager.${data.aws_region.current.name}.amazonaws.com"
      SECRET_TYPE              = "app_secrets"
      ENVIRONMENT              = var.environment
    }
  }

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-app-secrets-rotation"
    Purpose = "Secret rotation for application secrets"
  })
}

# IAM role for application secrets rotation Lambda
resource "aws_iam_role" "app_secrets_rotation" {
  count = var.enable_app_secrets_rotation ? 1 : 0
  name  = "${var.resource_prefix}-app-secrets-rotation-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
      Action = "sts:AssumeRole"
    }]
  })

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-app-secrets-rotation-role"
  })
}

resource "aws_iam_role_policy_attachment" "app_secrets_rotation_basic" {
  count      = var.enable_app_secrets_rotation ? 1 : 0
  role       = aws_iam_role.app_secrets_rotation[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "app_secrets_rotation_policy" {
  count = var.enable_app_secrets_rotation ? 1 : 0
  name  = "${var.resource_prefix}-app-secrets-rotation-policy"
  role  = aws_iam_role.app_secrets_rotation[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SecretsManagerAccess"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret",
          "secretsmanager:PutSecretValue",
          "secretsmanager:UpdateSecretVersionStage"
        ]
        Resource = aws_secretsmanager_secret.app_secrets.arn
      },
      {
        Sid    = "KMSAccess"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:GenerateDataKey"
        ]
        Resource = local.kms_key_arn
      },
      {
        Sid    = "GetRandomPassword"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetRandomPassword"
        ]
        Resource = "*"
      }
    ]
  })
}

resource "aws_lambda_permission" "app_secrets_rotation_invoke" {
  count         = var.enable_app_secrets_rotation ? 1 : 0
  statement_id  = "AllowSecretsManagerInvocation"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.app_secrets_rotation[0].function_name
  principal     = "secretsmanager.amazonaws.com"
  source_arn    = aws_secretsmanager_secret.app_secrets.arn
}

resource "aws_secretsmanager_secret_rotation" "app_secrets" {
  count               = var.enable_app_secrets_rotation ? 1 : 0
  secret_id           = aws_secretsmanager_secret.app_secrets.id
  rotation_lambda_arn = aws_lambda_function.app_secrets_rotation[0].arn

  rotation_rules {
    automatically_after_days = var.app_secrets_rotation_days
  }

  depends_on = [
    aws_lambda_permission.app_secrets_rotation_invoke,
    aws_iam_role_policy.app_secrets_rotation_policy
  ]
}

# ===========================================
# ENCRYPTION KEY ROTATION LAMBDA
# ===========================================

resource "aws_lambda_function" "encryption_key_rotation" {
  count = var.enable_encryption_key_rotation ? 1 : 0

  function_name = "${var.resource_prefix}-encryption-key-rotation"
  description   = "Lambda function for rotating encryption keys"
  role          = aws_iam_role.encryption_key_rotation[0].arn

  filename         = data.archive_file.encryption_key_rotation[0].output_path
  source_code_hash = data.archive_file.encryption_key_rotation[0].output_base64sha256
  handler          = "rotation_handler.lambda_handler"
  runtime          = "python3.11"

  timeout     = 120
  memory_size = 128

  environment {
    variables = {
      SECRETS_MANAGER_ENDPOINT = "https://secretsmanager.${data.aws_region.current.name}.amazonaws.com"
      SECRET_TYPE              = "encryption_key"
      KEY_LENGTH               = "32"
      ENVIRONMENT              = var.environment
    }
  }

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-encryption-key-rotation"
    Purpose = "Secret rotation for encryption keys"
  })
}

resource "aws_iam_role" "encryption_key_rotation" {
  count = var.enable_encryption_key_rotation ? 1 : 0
  name  = "${var.resource_prefix}-encryption-key-rotation-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
      Action = "sts:AssumeRole"
    }]
  })

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-encryption-key-rotation-role"
  })
}

resource "aws_iam_role_policy_attachment" "encryption_key_rotation_basic" {
  count      = var.enable_encryption_key_rotation ? 1 : 0
  role       = aws_iam_role.encryption_key_rotation[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "encryption_key_rotation_policy" {
  count = var.enable_encryption_key_rotation ? 1 : 0
  name  = "${var.resource_prefix}-encryption-key-rotation-policy"
  role  = aws_iam_role.encryption_key_rotation[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SecretsManagerAccess"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret",
          "secretsmanager:PutSecretValue",
          "secretsmanager:UpdateSecretVersionStage"
        ]
        Resource = [
          aws_secretsmanager_secret.app_secrets.arn,
          "arn:aws:secretsmanager:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:secret:rideflow/${var.environment}/*"
        ]
      },
      {
        Sid    = "KMSAccess"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:GenerateDataKey"
        ]
        Resource = local.kms_key_arn
      },
      {
        Sid    = "GetRandomPassword"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetRandomPassword"
        ]
        Resource = "*"
      }
    ]
  })
}

resource "aws_lambda_permission" "encryption_key_rotation_invoke" {
  count         = var.enable_encryption_key_rotation ? 1 : 0
  statement_id  = "AllowSecretsManagerInvocation"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.encryption_key_rotation[0].function_name
  principal     = "secretsmanager.amazonaws.com"
  source_arn    = aws_secretsmanager_secret.app_secrets.arn
}

# ===========================================
# SERVICE CREDENTIALS ROTATION LAMBDA
# ===========================================

resource "aws_lambda_function" "service_credentials_rotation" {
  count = var.enable_service_credentials_rotation ? 1 : 0

  function_name = "${var.resource_prefix}-service-creds-rotation"
  description   = "Lambda function for rotating microservice API credentials"
  role          = aws_iam_role.service_credentials_rotation[0].arn

  filename         = data.archive_file.service_credentials_rotation[0].output_path
  source_code_hash = data.archive_file.service_credentials_rotation[0].output_base64sha256
  handler          = "rotation_handler.lambda_handler"
  runtime          = "python3.11"

  timeout     = 120
  memory_size = 128

  environment {
    variables = {
      SECRETS_MANAGER_ENDPOINT = "https://secretsmanager.${data.aws_region.current.name}.amazonaws.com"
      SECRET_TYPE              = "service_credentials"
      ENVIRONMENT              = var.environment
    }
  }

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-service-creds-rotation"
    Purpose = "Secret rotation for microservice credentials"
  })
}

resource "aws_iam_role" "service_credentials_rotation" {
  count = var.enable_service_credentials_rotation ? 1 : 0
  name  = "${var.resource_prefix}-service-creds-rotation-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
      Action = "sts:AssumeRole"
    }]
  })

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-service-creds-rotation-role"
  })
}

resource "aws_iam_role_policy_attachment" "service_credentials_rotation_basic" {
  count      = var.enable_service_credentials_rotation ? 1 : 0
  role       = aws_iam_role.service_credentials_rotation[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

resource "aws_iam_role_policy" "service_credentials_rotation_policy" {
  count = var.enable_service_credentials_rotation ? 1 : 0
  name  = "${var.resource_prefix}-service-creds-rotation-policy"
  role  = aws_iam_role.service_credentials_rotation[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SecretsManagerAccess"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret",
          "secretsmanager:PutSecretValue",
          "secretsmanager:UpdateSecretVersionStage"
        ]
        Resource = "arn:aws:secretsmanager:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:secret:rideflow/${var.environment}/services/*"
      },
      {
        Sid    = "KMSAccess"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:GenerateDataKey"
        ]
        Resource = local.kms_key_arn
      },
      {
        Sid    = "GetRandomPassword"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetRandomPassword"
        ]
        Resource = "*"
      }
    ]
  })
}

# Permission for Secrets Manager to invoke the Lambda (for each service)
resource "aws_lambda_permission" "service_credentials_rotation_invoke" {
  for_each = var.enable_service_credentials_rotation ? toset(var.microservice_names) : []

  statement_id  = "AllowSecretsManagerInvocation-${replace(each.value, "-", "")}"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.service_credentials_rotation[0].function_name
  principal     = "secretsmanager.amazonaws.com"
  source_arn    = aws_secretsmanager_secret.service_credentials[each.value].arn
}

# Service credentials rotation configuration
resource "aws_secretsmanager_secret_rotation" "service_credentials" {
  for_each = var.enable_service_credentials_rotation ? toset(var.microservice_names) : []

  secret_id           = aws_secretsmanager_secret.service_credentials[each.value].id
  rotation_lambda_arn = aws_lambda_function.service_credentials_rotation[0].arn

  rotation_rules {
    automatically_after_days = var.service_credentials_rotation_days
  }

  depends_on = [
    aws_lambda_permission.service_credentials_rotation_invoke,
    aws_iam_role_policy.service_credentials_rotation_policy
  ]
}

# ===========================================
# CLOUDWATCH LOG GROUPS FOR ROTATION LAMBDAS
# ===========================================

resource "aws_cloudwatch_log_group" "database_rotation" {
  count             = var.enable_database_rotation ? 1 : 0
  name              = "/aws/lambda/${var.resource_prefix}-db-secrets-rotation"
  retention_in_days = 30
  kms_key_id        = local.kms_key_arn

  tags = local.default_tags
}

resource "aws_cloudwatch_log_group" "app_secrets_rotation" {
  count             = var.enable_app_secrets_rotation ? 1 : 0
  name              = "/aws/lambda/${var.resource_prefix}-app-secrets-rotation"
  retention_in_days = 30
  kms_key_id        = local.kms_key_arn

  tags = local.default_tags
}

resource "aws_cloudwatch_log_group" "encryption_key_rotation" {
  count             = var.enable_encryption_key_rotation ? 1 : 0
  name              = "/aws/lambda/${var.resource_prefix}-encryption-key-rotation"
  retention_in_days = 30
  kms_key_id        = local.kms_key_arn

  tags = local.default_tags
}

resource "aws_cloudwatch_log_group" "service_credentials_rotation" {
  count             = var.enable_service_credentials_rotation ? 1 : 0
  name              = "/aws/lambda/${var.resource_prefix}-service-creds-rotation"
  retention_in_days = 30
  kms_key_id        = local.kms_key_arn

  tags = local.default_tags
}

# ===========================================
# CLOUDWATCH ALARMS FOR ROTATION MONITORING
# ===========================================

resource "aws_cloudwatch_metric_alarm" "database_rotation_failure" {
  count               = var.enable_database_rotation && var.enable_rotation_monitoring ? 1 : 0
  alarm_name          = "${var.resource_prefix}-db-rotation-failure"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alarm when database secret rotation Lambda fails"

  dimensions = {
    FunctionName = aws_lambda_function.database_rotation[0].function_name
  }

  alarm_actions = var.rotation_alarm_actions
  ok_actions    = var.rotation_alarm_actions

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "app_secrets_rotation_failure" {
  count               = var.enable_app_secrets_rotation && var.enable_rotation_monitoring ? 1 : 0
  alarm_name          = "${var.resource_prefix}-app-secrets-rotation-failure"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alarm when application secrets rotation Lambda fails"

  dimensions = {
    FunctionName = aws_lambda_function.app_secrets_rotation[0].function_name
  }

  alarm_actions = var.rotation_alarm_actions
  ok_actions    = var.rotation_alarm_actions

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "service_credentials_rotation_failure" {
  count               = var.enable_service_credentials_rotation && var.enable_rotation_monitoring ? 1 : 0
  alarm_name          = "${var.resource_prefix}-service-creds-rotation-failure"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alarm when service credentials rotation Lambda fails"

  dimensions = {
    FunctionName = aws_lambda_function.service_credentials_rotation[0].function_name
  }

  alarm_actions = var.rotation_alarm_actions
  ok_actions    = var.rotation_alarm_actions

  tags = local.default_tags
}

# ===========================================
# EVENTBRIDGE RULES FOR ROTATION NOTIFICATIONS
# ===========================================

resource "aws_cloudwatch_event_rule" "rotation_success" {
  count       = var.enable_rotation_monitoring ? 1 : 0
  name        = "${var.resource_prefix}-secret-rotation-success"
  description = "Capture successful secret rotation events"

  event_pattern = jsonencode({
    source      = ["aws.secretsmanager"]
    detail-type = ["AWS API Call via CloudTrail"]
    detail = {
      eventSource = ["secretsmanager.amazonaws.com"]
      eventName   = ["RotateSecret"]
      errorCode   = [{ "exists" = false }]
    }
  })

  tags = local.default_tags
}

resource "aws_cloudwatch_event_rule" "rotation_failure" {
  count       = var.enable_rotation_monitoring ? 1 : 0
  name        = "${var.resource_prefix}-secret-rotation-failure"
  description = "Capture failed secret rotation events"

  event_pattern = jsonencode({
    source      = ["aws.secretsmanager"]
    detail-type = ["AWS API Call via CloudTrail"]
    detail = {
      eventSource = ["secretsmanager.amazonaws.com"]
      eventName   = ["RotateSecret"]
      errorCode   = [{ "exists" = true }]
    }
  })

  tags = local.default_tags
}
