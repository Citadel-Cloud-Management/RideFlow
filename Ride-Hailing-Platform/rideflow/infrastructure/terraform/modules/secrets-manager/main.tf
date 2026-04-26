# ===========================================
# RideFlow Secrets Manager Module
# AWS Secrets Manager - Secret Definitions and Rotation
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "secrets-manager"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# KMS KEY FOR SECRETS ENCRYPTION
# ===========================================

resource "aws_kms_key" "secrets" {
  count                   = var.create_kms_key ? 1 : 0
  description             = "KMS key for RideFlow secrets encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EnableIAMUserPermissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "AllowSecretsManagerAccess"
        Effect = "Allow"
        Principal = {
          Service = "secretsmanager.amazonaws.com"
        }
        Action = [
          "kms:Encrypt",
          "kms:Decrypt",
          "kms:ReEncrypt*",
          "kms:GenerateDataKey*",
          "kms:DescribeKey"
        ]
        Resource = "*"
      }
    ]
  })

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-secrets-kms"
  })
}

resource "aws_kms_alias" "secrets" {
  count         = var.create_kms_key ? 1 : 0
  name          = "alias/${var.resource_prefix}-secrets"
  target_key_id = aws_kms_key.secrets[0].key_id
}

locals {
  kms_key_arn = var.create_kms_key ? aws_kms_key.secrets[0].arn : var.kms_key_arn
}

# ===========================================
# APPLICATION SECRETS
# ===========================================

resource "aws_secretsmanager_secret" "app_secrets" {
  name       = "rideflow/${var.environment}/app-secrets"
  kms_key_id = local.kms_key_arn

  description = "Application secrets for RideFlow ${var.environment} environment"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-app-secrets"
    Purpose = "Application configuration secrets"
  })
}

resource "aws_secretsmanager_secret_version" "app_secrets" {
  secret_id = aws_secretsmanager_secret.app_secrets.id
  secret_string = jsonencode({
    jwt_secret           = random_password.jwt_secret.result
    api_key              = random_password.api_key.result
    encryption_key       = random_password.encryption_key.result
    session_secret       = random_password.session_secret.result
    webhook_signing_key  = random_password.webhook_signing_key.result
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# DATABASE CREDENTIALS
# ===========================================

resource "aws_secretsmanager_secret" "database" {
  name       = "rideflow/${var.environment}/database"
  kms_key_id = local.kms_key_arn

  description = "Database credentials for RideFlow ${var.environment}"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-database-credentials"
    Purpose = "Database connection credentials"
  })
}

resource "aws_secretsmanager_secret_version" "database" {
  count     = var.database_credentials != null ? 1 : 0
  secret_id = aws_secretsmanager_secret.database.id
  secret_string = jsonencode({
    username = var.database_credentials.username
    password = var.database_credentials.password
    host     = var.database_credentials.host
    port     = var.database_credentials.port
    database = var.database_credentials.database
    engine   = var.database_credentials.engine
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# REDIS CREDENTIALS
# ===========================================

resource "aws_secretsmanager_secret" "redis" {
  name       = "rideflow/${var.environment}/redis"
  kms_key_id = local.kms_key_arn

  description = "Redis credentials for RideFlow ${var.environment}"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-redis-credentials"
    Purpose = "Redis connection credentials"
  })
}

resource "aws_secretsmanager_secret_version" "redis" {
  count     = var.redis_credentials != null ? 1 : 0
  secret_id = aws_secretsmanager_secret.redis.id
  secret_string = jsonencode({
    host     = var.redis_credentials.host
    port     = var.redis_credentials.port
    password = var.redis_credentials.password
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# REDIS CLUSTER CREDENTIALS (MID-002)
# For Kubernetes Redis cluster authentication
# ===========================================

resource "aws_secretsmanager_secret" "redis_cluster" {
  name       = "rideflow/redis/cluster-credentials"
  kms_key_id = local.kms_key_arn

  description = "Redis cluster authentication credentials (MID-002)"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name     = "rideflow-redis-cluster-credentials"
    Purpose  = "Redis cluster authentication"
    Security = "MID-002"
  })
}

resource "random_password" "redis_cluster_password" {
  length           = 32
  special          = true
  override_special = "!@#$%^&*()-_=+[]{}|"
}

resource "random_id" "redis_config_suffix" {
  byte_length = 8
}

resource "aws_secretsmanager_secret_version" "redis_cluster" {
  secret_id = aws_secretsmanager_secret.redis_cluster.id
  secret_string = jsonencode({
    password      = random_password.redis_cluster_password.result
    config-suffix = random_id.redis_config_suffix.hex
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# KAFKA SASL CREDENTIALS
# For Kafka SASL/SCRAM authentication
# ===========================================

resource "aws_secretsmanager_secret" "kafka_sasl" {
  name       = "rideflow/kafka/sasl-credentials"
  kms_key_id = local.kms_key_arn

  description = "Kafka SASL authentication credentials"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-kafka-sasl-credentials"
    Purpose = "Kafka SASL authentication"
  })
}

resource "random_password" "kafka_admin_password" {
  length           = 32
  special          = true
  override_special = "!@#$%^&*()-_=+"
}

resource "random_password" "kafka_service_password" {
  length           = 32
  special          = true
  override_special = "!@#$%^&*()-_=+"
}

resource "aws_secretsmanager_secret_version" "kafka_sasl" {
  secret_id = aws_secretsmanager_secret.kafka_sasl.id
  secret_string = jsonencode({
    admin_username   = "kafka-admin"
    admin_password   = random_password.kafka_admin_password.result
    username         = "rideflow-services"
    password         = random_password.kafka_service_password.result
    mechanism        = "SCRAM-SHA-512"
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# MESSAGE SIGNING SECRET
# For SQS/SNS HMAC message signing
# ===========================================

resource "aws_secretsmanager_secret" "message_signing" {
  name       = "rideflow/${var.environment}/message-signing"
  kms_key_id = local.kms_key_arn

  description = "Secret key for SQS/SNS message signing (HMAC)"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-message-signing-secret"
    Purpose = "Message authentication and integrity"
  })
}

resource "random_password" "message_signing_secret" {
  length  = 64
  special = false
}

resource "aws_secretsmanager_secret_version" "message_signing" {
  secret_id = aws_secretsmanager_secret.message_signing.id
  secret_string = jsonencode({
    secret_key = random_password.message_signing_secret.result
    algorithm  = "sha256"
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# PAYMENT GATEWAY CREDENTIALS
# ===========================================

resource "aws_secretsmanager_secret" "payment_gateway" {
  name       = "rideflow/${var.environment}/payment-gateway"
  kms_key_id = local.kms_key_arn

  description = "Payment gateway API credentials for RideFlow ${var.environment}"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-payment-gateway"
    Purpose = "Payment provider API credentials"
  })
}

resource "aws_secretsmanager_secret_version" "payment_gateway" {
  count     = var.payment_gateway_credentials != null ? 1 : 0
  secret_id = aws_secretsmanager_secret.payment_gateway.id
  secret_string = jsonencode({
    stripe_api_key        = var.payment_gateway_credentials.stripe_api_key
    stripe_webhook_secret = var.payment_gateway_credentials.stripe_webhook_secret
    stripe_publishable_key = var.payment_gateway_credentials.stripe_publishable_key
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# THIRD PARTY API KEYS
# ===========================================

resource "aws_secretsmanager_secret" "third_party_apis" {
  name       = "rideflow/${var.environment}/third-party-apis"
  kms_key_id = local.kms_key_arn

  description = "Third party API credentials for RideFlow ${var.environment}"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-third-party-apis"
    Purpose = "External service API credentials"
  })
}

resource "aws_secretsmanager_secret_version" "third_party_apis" {
  count     = var.third_party_api_keys != null ? 1 : 0
  secret_id = aws_secretsmanager_secret.third_party_apis.id
  secret_string = jsonencode({
    google_maps_api_key = var.third_party_api_keys.google_maps_api_key
    twilio_account_sid  = var.third_party_api_keys.twilio_account_sid
    twilio_auth_token   = var.third_party_api_keys.twilio_auth_token
    sendgrid_api_key    = var.third_party_api_keys.sendgrid_api_key
    firebase_api_key    = var.third_party_api_keys.firebase_api_key
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# SERVICE-TO-SERVICE CREDENTIALS
# ===========================================

resource "aws_secretsmanager_secret" "service_credentials" {
  for_each = toset(var.microservice_names)

  name       = "rideflow/${var.environment}/services/${each.value}"
  kms_key_id = local.kms_key_arn

  description = "Service credentials for ${each.value} in RideFlow ${var.environment}"

  recovery_window_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.default_tags, {
    Name    = "rideflow-${each.value}-credentials"
    Service = each.value
    Purpose = "Microservice authentication credentials"
  })
}

resource "aws_secretsmanager_secret_version" "service_credentials" {
  for_each = toset(var.microservice_names)

  secret_id = aws_secretsmanager_secret.service_credentials[each.value].id
  secret_string = jsonencode({
    api_key    = random_password.service_api_keys[each.value].result
    service_id = each.value
  })

  lifecycle {
    ignore_changes = [secret_string]
  }
}

# ===========================================
# RANDOM PASSWORD GENERATION
# ===========================================

resource "random_password" "jwt_secret" {
  length           = 64
  special          = true
  override_special = "!@#$%^&*"
}

resource "random_password" "api_key" {
  length  = 32
  special = false
}

resource "random_password" "encryption_key" {
  length  = 32
  special = false
}

resource "random_password" "session_secret" {
  length           = 48
  special          = true
  override_special = "!@#$%^&*"
}

resource "random_password" "webhook_signing_key" {
  length  = 32
  special = false
}

resource "random_password" "service_api_keys" {
  for_each = toset(var.microservice_names)
  length   = 32
  special  = false
}

# ===========================================
# SECRET ROTATION (Optional)
# ===========================================

resource "aws_secretsmanager_secret_rotation" "database" {
  count               = var.enable_database_rotation && var.rotation_lambda_arn != "" ? 1 : 0
  secret_id           = aws_secretsmanager_secret.database.id
  rotation_lambda_arn = var.rotation_lambda_arn

  rotation_rules {
    automatically_after_days = var.rotation_days
  }
}

# ===========================================
# IAM POLICY FOR SECRETS ACCESS
# ===========================================

resource "aws_iam_policy" "secrets_read" {
  name        = "${var.resource_prefix}-secrets-read"
  description = "Policy to read RideFlow secrets"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret"
        ]
        Resource = [
          aws_secretsmanager_secret.app_secrets.arn,
          aws_secretsmanager_secret.database.arn,
          aws_secretsmanager_secret.redis.arn,
          "${aws_secretsmanager_secret.app_secrets.arn}*",
          "${aws_secretsmanager_secret.database.arn}*",
          "${aws_secretsmanager_secret.redis.arn}*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:DescribeKey"
        ]
        Resource = local.kms_key_arn
      }
    ]
  })

  tags = local.default_tags
}

resource "aws_iam_policy" "secrets_full" {
  name        = "${var.resource_prefix}-secrets-full"
  description = "Policy for full secrets management"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "secretsmanager:*"
        ]
        Resource = "arn:aws:secretsmanager:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:secret:rideflow/${var.environment}/*"
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Encrypt",
          "kms:Decrypt",
          "kms:ReEncrypt*",
          "kms:GenerateDataKey*",
          "kms:DescribeKey"
        ]
        Resource = local.kms_key_arn
      }
    ]
  })

  tags = local.default_tags
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}
