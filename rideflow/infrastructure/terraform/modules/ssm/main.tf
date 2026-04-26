# ===========================================
# RideFlow SSM Module
# AWS Systems Manager Parameter Store Parameters
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "ssm"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  parameter_prefix = "/rideflow/${var.environment}"
}

# ===========================================
# APPLICATION CONFIGURATION PARAMETERS
# ===========================================

resource "aws_ssm_parameter" "app_name" {
  name  = "${local.parameter_prefix}/app/name"
  type  = "String"
  value = var.app_name

  tags = merge(local.default_tags, {
    Name = "app-name"
  })
}

resource "aws_ssm_parameter" "app_version" {
  name  = "${local.parameter_prefix}/app/version"
  type  = "String"
  value = var.app_version

  tags = merge(local.default_tags, {
    Name = "app-version"
  })

  lifecycle {
    ignore_changes = [value]
  }
}

resource "aws_ssm_parameter" "log_level" {
  name  = "${local.parameter_prefix}/app/log-level"
  type  = "String"
  value = var.environment == "prod" ? "INFO" : "DEBUG"

  tags = merge(local.default_tags, {
    Name = "log-level"
  })
}

resource "aws_ssm_parameter" "feature_flags" {
  name  = "${local.parameter_prefix}/app/feature-flags"
  type  = "String"
  value = jsonencode(var.feature_flags)

  tags = merge(local.default_tags, {
    Name = "feature-flags"
  })
}

# ===========================================
# DATABASE CONFIGURATION
# ===========================================

resource "aws_ssm_parameter" "database_host" {
  name  = "${local.parameter_prefix}/database/host"
  type  = "String"
  value = var.database_config.host

  tags = merge(local.default_tags, {
    Name = "database-host"
  })
}

resource "aws_ssm_parameter" "database_port" {
  name  = "${local.parameter_prefix}/database/port"
  type  = "String"
  value = tostring(var.database_config.port)

  tags = merge(local.default_tags, {
    Name = "database-port"
  })
}

resource "aws_ssm_parameter" "database_name" {
  name  = "${local.parameter_prefix}/database/name"
  type  = "String"
  value = var.database_config.name

  tags = merge(local.default_tags, {
    Name = "database-name"
  })
}

resource "aws_ssm_parameter" "database_max_connections" {
  name  = "${local.parameter_prefix}/database/max-connections"
  type  = "String"
  value = tostring(var.database_config.max_connections)

  tags = merge(local.default_tags, {
    Name = "database-max-connections"
  })
}

resource "aws_ssm_parameter" "database_ssl_mode" {
  name  = "${local.parameter_prefix}/database/ssl-mode"
  type  = "String"
  value = var.database_config.ssl_mode

  tags = merge(local.default_tags, {
    Name = "database-ssl-mode"
  })
}

# ===========================================
# CACHE CONFIGURATION
# ===========================================

resource "aws_ssm_parameter" "redis_host" {
  name  = "${local.parameter_prefix}/cache/redis-host"
  type  = "String"
  value = var.redis_config.host

  tags = merge(local.default_tags, {
    Name = "redis-host"
  })
}

resource "aws_ssm_parameter" "redis_port" {
  name  = "${local.parameter_prefix}/cache/redis-port"
  type  = "String"
  value = tostring(var.redis_config.port)

  tags = merge(local.default_tags, {
    Name = "redis-port"
  })
}

resource "aws_ssm_parameter" "redis_ttl" {
  name  = "${local.parameter_prefix}/cache/default-ttl"
  type  = "String"
  value = tostring(var.redis_config.default_ttl)

  tags = merge(local.default_tags, {
    Name = "redis-ttl"
  })
}

resource "aws_ssm_parameter" "redis_cluster_mode" {
  name  = "${local.parameter_prefix}/cache/cluster-mode"
  type  = "String"
  value = var.redis_config.cluster_mode ? "enabled" : "disabled"

  tags = merge(local.default_tags, {
    Name = "redis-cluster-mode"
  })
}

# ===========================================
# API CONFIGURATION
# ===========================================

resource "aws_ssm_parameter" "api_rate_limit" {
  name  = "${local.parameter_prefix}/api/rate-limit"
  type  = "String"
  value = tostring(var.api_config.rate_limit)

  tags = merge(local.default_tags, {
    Name = "api-rate-limit"
  })
}

resource "aws_ssm_parameter" "api_timeout" {
  name  = "${local.parameter_prefix}/api/timeout"
  type  = "String"
  value = tostring(var.api_config.timeout)

  tags = merge(local.default_tags, {
    Name = "api-timeout"
  })
}

resource "aws_ssm_parameter" "api_cors_origins" {
  name  = "${local.parameter_prefix}/api/cors-origins"
  type  = "StringList"
  value = join(",", var.api_config.cors_origins)

  tags = merge(local.default_tags, {
    Name = "api-cors-origins"
  })
}

resource "aws_ssm_parameter" "api_base_url" {
  name  = "${local.parameter_prefix}/api/base-url"
  type  = "String"
  value = var.api_config.base_url

  tags = merge(local.default_tags, {
    Name = "api-base-url"
  })
}

# ===========================================
# SERVICE DISCOVERY CONFIGURATION
# ===========================================

resource "aws_ssm_parameter" "service_endpoints" {
  for_each = var.service_endpoints

  name  = "${local.parameter_prefix}/services/${each.key}/endpoint"
  type  = "String"
  value = each.value

  tags = merge(local.default_tags, {
    Name    = "${each.key}-endpoint"
    Service = each.key
  })
}

# ===========================================
# AWS RESOURCE REFERENCES
# ===========================================

resource "aws_ssm_parameter" "sqs_queues" {
  for_each = var.sqs_queue_urls

  name  = "${local.parameter_prefix}/queues/${each.key}"
  type  = "String"
  value = each.value

  tags = merge(local.default_tags, {
    Name = "sqs-${each.key}"
  })
}

resource "aws_ssm_parameter" "sns_topics" {
  for_each = var.sns_topic_arns

  name  = "${local.parameter_prefix}/topics/${each.key}"
  type  = "String"
  value = each.value

  tags = merge(local.default_tags, {
    Name = "sns-${each.key}"
  })
}

resource "aws_ssm_parameter" "s3_buckets" {
  for_each = var.s3_bucket_names

  name  = "${local.parameter_prefix}/buckets/${each.key}"
  type  = "String"
  value = each.value

  tags = merge(local.default_tags, {
    Name = "s3-${each.key}"
  })
}

# ===========================================
# RIDE SERVICE CONFIGURATION
# ===========================================

resource "aws_ssm_parameter" "ride_matching_radius" {
  name  = "${local.parameter_prefix}/ride/matching-radius-km"
  type  = "String"
  value = tostring(var.ride_config.matching_radius_km)

  tags = merge(local.default_tags, {
    Name = "ride-matching-radius"
  })
}

resource "aws_ssm_parameter" "ride_max_wait_time" {
  name  = "${local.parameter_prefix}/ride/max-wait-time-minutes"
  type  = "String"
  value = tostring(var.ride_config.max_wait_time_minutes)

  tags = merge(local.default_tags, {
    Name = "ride-max-wait-time"
  })
}

resource "aws_ssm_parameter" "ride_cancellation_fee" {
  name  = "${local.parameter_prefix}/ride/cancellation-fee"
  type  = "String"
  value = tostring(var.ride_config.cancellation_fee)

  tags = merge(local.default_tags, {
    Name = "ride-cancellation-fee"
  })
}

resource "aws_ssm_parameter" "ride_surge_multiplier_max" {
  name  = "${local.parameter_prefix}/ride/surge-multiplier-max"
  type  = "String"
  value = tostring(var.ride_config.surge_multiplier_max)

  tags = merge(local.default_tags, {
    Name = "ride-surge-multiplier-max"
  })
}

# ===========================================
# PAYMENT CONFIGURATION
# ===========================================

resource "aws_ssm_parameter" "payment_currency" {
  name  = "${local.parameter_prefix}/payment/currency"
  type  = "String"
  value = var.payment_config.currency

  tags = merge(local.default_tags, {
    Name = "payment-currency"
  })
}

resource "aws_ssm_parameter" "payment_min_amount" {
  name  = "${local.parameter_prefix}/payment/min-amount"
  type  = "String"
  value = tostring(var.payment_config.min_amount)

  tags = merge(local.default_tags, {
    Name = "payment-min-amount"
  })
}

resource "aws_ssm_parameter" "payment_max_amount" {
  name  = "${local.parameter_prefix}/payment/max-amount"
  type  = "String"
  value = tostring(var.payment_config.max_amount)

  tags = merge(local.default_tags, {
    Name = "payment-max-amount"
  })
}

resource "aws_ssm_parameter" "payment_retry_attempts" {
  name  = "${local.parameter_prefix}/payment/retry-attempts"
  type  = "String"
  value = tostring(var.payment_config.retry_attempts)

  tags = merge(local.default_tags, {
    Name = "payment-retry-attempts"
  })
}

# ===========================================
# SECURE PARAMETERS (Encrypted)
# ===========================================

resource "aws_ssm_parameter" "google_maps_api_key" {
  count = var.google_maps_api_key != "" ? 1 : 0

  name   = "${local.parameter_prefix}/external/google-maps-api-key"
  type   = "SecureString"
  value  = var.google_maps_api_key
  key_id = var.kms_key_id

  tags = merge(local.default_tags, {
    Name      = "google-maps-api-key"
    Encrypted = "true"
  })
}

# ===========================================
# IAM POLICY FOR PARAMETER ACCESS
# ===========================================

resource "aws_iam_policy" "ssm_read" {
  name        = "${var.resource_prefix}-ssm-read"
  description = "Policy to read RideFlow SSM parameters"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ssm:GetParameter",
          "ssm:GetParameters",
          "ssm:GetParametersByPath"
        ]
        Resource = "arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:parameter${local.parameter_prefix}/*"
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = var.kms_key_id != "" ? var.kms_key_id : "*"
        Condition = {
          StringEquals = {
            "kms:ViaService" = "ssm.${data.aws_region.current.name}.amazonaws.com"
          }
        }
      }
    ]
  })

  tags = local.default_tags
}

resource "aws_iam_policy" "ssm_write" {
  name        = "${var.resource_prefix}-ssm-write"
  description = "Policy to write RideFlow SSM parameters"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ssm:PutParameter",
          "ssm:DeleteParameter",
          "ssm:AddTagsToResource",
          "ssm:RemoveTagsFromResource"
        ]
        Resource = "arn:aws:ssm:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:parameter${local.parameter_prefix}/*"
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Encrypt",
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = var.kms_key_id != "" ? var.kms_key_id : "*"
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
