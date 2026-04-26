# ===========================================
# RideFlow IRSA Module (IAM Roles for Service Accounts)
# Per-service least-privilege IAM roles
# MID-001: Fix shared IAM role across all services
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "irsa"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  # OIDC provider URL without https://
  oidc_provider = replace(var.oidc_provider_url, "https://", "")
}

# ===========================================
# USER SERVICE IRSA
# Permissions: DynamoDB (users table), S3 (profile photos), SES (email)
# ===========================================

resource "aws_iam_role" "user_service" {
  name = "${var.resource_prefix}-user-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:user-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "user-service"
  })
}

resource "aws_iam_role_policy" "user_service" {
  name = "${var.resource_prefix}-user-service-policy"
  role = aws_iam_role.user_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DynamoDBUserTable"
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:Query",
          "dynamodb:Scan"
        ]
        Resource = [
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-users",
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-users/index/*"
        ]
      },
      {
        Sid    = "S3ProfilePhotos"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject"
        ]
        Resource = "arn:aws:s3:::${var.resource_prefix}-profile-photos/*"
      },
      {
        Sid    = "SESSendEmail"
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "ses:FromAddress" = var.ses_verified_email
          }
        }
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# DRIVER SERVICE IRSA
# Permissions: DynamoDB (drivers table), S3 (documents), Location Service
# ===========================================

resource "aws_iam_role" "driver_service" {
  name = "${var.resource_prefix}-driver-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:driver-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "driver-service"
  })
}

resource "aws_iam_role_policy" "driver_service" {
  name = "${var.resource_prefix}-driver-service-policy"
  role = aws_iam_role.driver_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DynamoDBDriverTable"
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:DeleteItem",
          "dynamodb:Query",
          "dynamodb:Scan"
        ]
        Resource = [
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-drivers",
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-drivers/index/*"
        ]
      },
      {
        Sid    = "S3DriverDocuments"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject"
        ]
        Resource = "arn:aws:s3:::${var.resource_prefix}-driver-documents/*"
      },
      {
        Sid    = "LocationServiceTracker"
        Effect = "Allow"
        Action = [
          "geo:BatchUpdateDevicePosition",
          "geo:GetDevicePosition",
          "geo:GetDevicePositionHistory"
        ]
        Resource = "arn:aws:geo:${var.aws_region}:${var.account_id}:tracker/${var.resource_prefix}-driver-tracker"
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# MATCHING SERVICE IRSA
# Permissions: SQS (ride requests), SNS (notifications), DynamoDB (matching)
# ===========================================

resource "aws_iam_role" "matching_service" {
  name = "${var.resource_prefix}-matching-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:matching-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "matching-service"
  })
}

resource "aws_iam_role_policy" "matching_service" {
  name = "${var.resource_prefix}-matching-service-policy"
  role = aws_iam_role.matching_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SQSRideMatching"
        Effect = "Allow"
        Action = [
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:SendMessage"
        ]
        Resource = [
          "arn:aws:sqs:${var.aws_region}:${var.account_id}:${var.resource_prefix}-driver-matching.fifo",
          "arn:aws:sqs:${var.aws_region}:${var.account_id}:${var.resource_prefix}-ride-requests"
        ]
      },
      {
        Sid    = "SNSPublish"
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = [
          "arn:aws:sns:${var.aws_region}:${var.account_id}:${var.resource_prefix}-ride-events",
          "arn:aws:sns:${var.aws_region}:${var.account_id}:${var.resource_prefix}-driver-events"
        ]
      },
      {
        Sid    = "DynamoDBMatching"
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:Query"
        ]
        Resource = [
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-ride-matches",
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-ride-matches/index/*"
        ]
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# PAYMENT SERVICE IRSA
# Permissions: SQS (payments), SNS (payment events), Secrets Manager
# ===========================================

resource "aws_iam_role" "payment_service" {
  name = "${var.resource_prefix}-payment-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:payment-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "payment-service"
  })
}

resource "aws_iam_role_policy" "payment_service" {
  name = "${var.resource_prefix}-payment-service-policy"
  role = aws_iam_role.payment_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SQSPayments"
        Effect = "Allow"
        Action = [
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:SendMessage"
        ]
        Resource = "arn:aws:sqs:${var.aws_region}:${var.account_id}:${var.resource_prefix}-payments"
      },
      {
        Sid    = "SNSPaymentEvents"
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = "arn:aws:sns:${var.aws_region}:${var.account_id}:${var.resource_prefix}-payment-events"
      },
      {
        Sid    = "SecretsManagerPaymentKeys"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue"
        ]
        Resource = "arn:aws:secretsmanager:${var.aws_region}:${var.account_id}:secret:${var.resource_prefix}/payment/*"
      },
      {
        Sid    = "DynamoDBPayments"
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:Query"
        ]
        Resource = [
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-payments",
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-payments/index/*"
        ]
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# NOTIFICATION SERVICE IRSA
# Permissions: SQS (notifications), SNS (push), SES (email), Pinpoint (SMS)
# ===========================================

resource "aws_iam_role" "notification_service" {
  name = "${var.resource_prefix}-notification-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:notification-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "notification-service"
  })
}

resource "aws_iam_role_policy" "notification_service" {
  name = "${var.resource_prefix}-notification-service-policy"
  role = aws_iam_role.notification_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SQSNotifications"
        Effect = "Allow"
        Action = [
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes"
        ]
        Resource = "arn:aws:sqs:${var.aws_region}:${var.account_id}:${var.resource_prefix}-notifications"
      },
      {
        Sid    = "SNSPush"
        Effect = "Allow"
        Action = [
          "sns:Publish",
          "sns:CreatePlatformEndpoint",
          "sns:DeleteEndpoint",
          "sns:GetEndpointAttributes",
          "sns:SetEndpointAttributes"
        ]
        Resource = [
          "arn:aws:sns:${var.aws_region}:${var.account_id}:${var.resource_prefix}-user-notifications",
          "arn:aws:sns:${var.aws_region}:${var.account_id}:app/*"
        ]
      },
      {
        Sid    = "SESSendEmail"
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail",
          "ses:SendTemplatedEmail"
        ]
        Resource = "*"
      },
      {
        Sid    = "PinpointSMS"
        Effect = "Allow"
        Action = [
          "mobiletargeting:SendMessages"
        ]
        Resource = "arn:aws:mobiletargeting:${var.aws_region}:${var.account_id}:apps/${var.pinpoint_app_id}/messages"
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# PRICING SERVICE IRSA
# Permissions: DynamoDB (pricing rules), S3 (surge data)
# ===========================================

resource "aws_iam_role" "pricing_service" {
  name = "${var.resource_prefix}-pricing-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:pricing-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "pricing-service"
  })
}

resource "aws_iam_role_policy" "pricing_service" {
  name = "${var.resource_prefix}-pricing-service-policy"
  role = aws_iam_role.pricing_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DynamoDBPricing"
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:Query",
          "dynamodb:Scan"
        ]
        Resource = [
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-pricing-rules",
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-surge-zones"
        ]
      },
      {
        Sid    = "S3SurgeData"
        Effect = "Allow"
        Action = [
          "s3:GetObject"
        ]
        Resource = "arn:aws:s3:::${var.resource_prefix}-pricing-data/*"
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# SAFETY SERVICE IRSA
# Permissions: SNS (emergency alerts), DynamoDB (incidents), Location Service
# ===========================================

resource "aws_iam_role" "safety_service" {
  name = "${var.resource_prefix}-safety-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:safety-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "safety-service"
  })
}

resource "aws_iam_role_policy" "safety_service" {
  name = "${var.resource_prefix}-safety-service-policy"
  role = aws_iam_role.safety_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SNSEmergencyAlerts"
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = "arn:aws:sns:${var.aws_region}:${var.account_id}:${var.resource_prefix}-system-alerts"
      },
      {
        Sid    = "DynamoDBIncidents"
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:PutItem",
          "dynamodb:UpdateItem",
          "dynamodb:Query"
        ]
        Resource = [
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-safety-incidents",
          "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-safety-incidents/index/*"
        ]
      },
      {
        Sid    = "LocationServiceGeofencing"
        Effect = "Allow"
        Action = [
          "geo:GetGeofence",
          "geo:ListGeofences",
          "geo:PutGeofence"
        ]
        Resource = "arn:aws:geo:${var.aws_region}:${var.account_id}:geofence-collection/${var.resource_prefix}-safety-zones"
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# ANALYTICS SERVICE IRSA
# Permissions: SQS (analytics events), S3 (data lake), Kinesis, Athena
# ===========================================

resource "aws_iam_role" "analytics_service" {
  name = "${var.resource_prefix}-analytics-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:analytics-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "analytics-service"
  })
}

resource "aws_iam_role_policy" "analytics_service" {
  name = "${var.resource_prefix}-analytics-service-policy"
  role = aws_iam_role.analytics_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SQSAnalytics"
        Effect = "Allow"
        Action = [
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes"
        ]
        Resource = "arn:aws:sqs:${var.aws_region}:${var.account_id}:${var.resource_prefix}-analytics"
      },
      {
        Sid    = "S3DataLake"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:ListBucket"
        ]
        Resource = [
          "arn:aws:s3:::${var.resource_prefix}-analytics-data",
          "arn:aws:s3:::${var.resource_prefix}-analytics-data/*"
        ]
      },
      {
        Sid    = "KinesisDataStreams"
        Effect = "Allow"
        Action = [
          "kinesis:PutRecord",
          "kinesis:PutRecords",
          "kinesis:GetRecords",
          "kinesis:GetShardIterator",
          "kinesis:DescribeStream"
        ]
        Resource = "arn:aws:kinesis:${var.aws_region}:${var.account_id}:stream/${var.resource_prefix}-analytics-stream"
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# AI SERVICE IRSA
# Permissions: SageMaker, S3 (ML models), Bedrock
# ===========================================

resource "aws_iam_role" "ai_service" {
  name = "${var.resource_prefix}-ai-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:ai-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "ai-service"
  })
}

resource "aws_iam_role_policy" "ai_service" {
  name = "${var.resource_prefix}-ai-service-policy"
  role = aws_iam_role.ai_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SageMakerInference"
        Effect = "Allow"
        Action = [
          "sagemaker:InvokeEndpoint"
        ]
        Resource = "arn:aws:sagemaker:${var.aws_region}:${var.account_id}:endpoint/${var.resource_prefix}-*"
      },
      {
        Sid    = "S3MLModels"
        Effect = "Allow"
        Action = [
          "s3:GetObject"
        ]
        Resource = "arn:aws:s3:::${var.resource_prefix}-ml-models/*"
      },
      {
        Sid    = "BedrockInvoke"
        Effect = "Allow"
        Action = [
          "bedrock:InvokeModel",
          "bedrock:InvokeModelWithResponseStream"
        ]
        Resource = "arn:aws:bedrock:${var.aws_region}::foundation-model/*"
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}

# ===========================================
# ADMIN SERVICE IRSA
# Permissions: CloudWatch, CloudTrail, IAM (read-only), all DynamoDB tables
# ===========================================

resource "aws_iam_role" "admin_service" {
  name = "${var.resource_prefix}-admin-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:admin-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, {
    Service = "admin-service"
  })
}

resource "aws_iam_role_policy" "admin_service" {
  name = "${var.resource_prefix}-admin-service-policy"
  role = aws_iam_role.admin_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "CloudWatchReadOnly"
        Effect = "Allow"
        Action = [
          "cloudwatch:GetMetricData",
          "cloudwatch:GetMetricStatistics",
          "cloudwatch:ListMetrics",
          "cloudwatch:DescribeAlarms"
        ]
        Resource = "*"
      },
      {
        Sid    = "CloudTrailReadOnly"
        Effect = "Allow"
        Action = [
          "cloudtrail:LookupEvents",
          "cloudtrail:GetEventSelectors"
        ]
        Resource = "*"
      },
      {
        Sid    = "DynamoDBAdminRead"
        Effect = "Allow"
        Action = [
          "dynamodb:GetItem",
          "dynamodb:Query",
          "dynamodb:Scan",
          "dynamodb:DescribeTable"
        ]
        Resource = "arn:aws:dynamodb:${var.aws_region}:${var.account_id}:table/${var.resource_prefix}-*"
      },
      {
        Sid    = "KMSDecrypt"
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = var.kms_key_arn
      }
    ]
  })
}
