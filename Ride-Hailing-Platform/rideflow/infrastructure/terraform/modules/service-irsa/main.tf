# ===========================================
# Service IRSA Module
# Per-service least-privilege IAM roles for
# all RideFlow microservices via IRSA
# ===========================================

terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
  }
}

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
  region     = data.aws_region.current.name

  default_tags = merge(var.tags, {
    Module      = "service-irsa"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  oidc_provider = var.eks_oidc_provider

  # Secrets Manager ARN pattern scoped to environment
  secrets_arn_prefix = "arn:aws:secretsmanager:${local.region}:${local.account_id}:secret:${var.resource_prefix}/${var.environment}"

  # Common CloudWatch write policy statement
  cloudwatch_write_statement = {
    Sid    = "CloudWatchWrite"
    Effect = "Allow"
    Action = [
      "cloudwatch:PutMetricData"
    ]
    Resource = "*"
    Condition = {
      StringEquals = {
        "cloudwatch:namespace" = "${var.resource_prefix}/${var.environment}"
      }
    }
  }

  cloudwatch_logs_statement = {
    Sid    = "CloudWatchLogs"
    Effect = "Allow"
    Action = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
      "logs:DescribeLogStreams"
    ]
    Resource = "arn:aws:logs:${local.region}:${local.account_id}:log-group:/aws/eks/${var.resource_prefix}/${var.environment}/*"
  }

  secrets_read_statement = {
    Sid    = "SecretsManagerRead"
    Effect = "Allow"
    Action = [
      "secretsmanager:GetSecretValue",
      "secretsmanager:DescribeSecret"
    ]
  }

  xray_write_statement = {
    Sid    = "XRayWrite"
    Effect = "Allow"
    Action = [
      "xray:PutTraceSegments",
      "xray:PutTelemetryRecords",
      "xray:GetSamplingRules",
      "xray:GetSamplingTargets"
    ]
    Resource = "*"
  }
}

# Helper: create an IRSA trust policy for a given service account
# Used by all service roles below

# ===========================================
# 1. API GATEWAY
# Secrets Manager (read), CloudWatch (write), X-Ray (write)
# ===========================================

resource "aws_iam_role" "api_gateway" {
  name = "${var.resource_prefix}-${var.environment}-api-gateway-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:api-gateway-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "api-gateway" })
}

resource "aws_iam_role_policy" "api_gateway" {
  name = "${var.resource_prefix}-api-gateway-policy"
  role = aws_iam_role.api_gateway.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/api-gateway/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
      local.xray_write_statement,
    ]
  })
}

# ===========================================
# 2. AUTH SERVICE
# Secrets Manager (read), SES (send), Cognito (optional), CloudWatch
# ===========================================

resource "aws_iam_role" "auth_service" {
  name = "${var.resource_prefix}-${var.environment}-auth-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:auth-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "auth-service" })
}

resource "aws_iam_role_policy" "auth_service" {
  name = "${var.resource_prefix}-auth-service-policy"
  role = aws_iam_role.auth_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(
      [
        merge(local.secrets_read_statement, {
          Resource = "${local.secrets_arn_prefix}/auth-service/*"
        }),
        {
          Sid    = "SESSendEmail"
          Effect = "Allow"
          Action = [
            "ses:SendEmail",
            "ses:SendRawEmail"
          ]
          Resource = var.ses_identity_arn != "" ? var.ses_identity_arn : "arn:aws:ses:${local.region}:${local.account_id}:identity/*"
          Condition = {
            StringEquals = {
              "ses:FromAddress" = "auth@${var.resource_prefix}.com"
            }
          }
        },
        local.cloudwatch_write_statement,
        local.cloudwatch_logs_statement,
      ],
      var.cognito_user_pool_arn != "" ? [{
        Sid    = "CognitoAuth"
        Effect = "Allow"
        Action = [
          "cognito-idp:AdminInitiateAuth",
          "cognito-idp:AdminGetUser",
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminSetUserPassword",
          "cognito-idp:AdminUpdateUserAttributes",
          "cognito-idp:AdminDisableUser",
          "cognito-idp:AdminEnableUser"
        ]
        Resource = var.cognito_user_pool_arn
      }] : []
    )
  })
}

# ===========================================
# 3. USER SERVICE
# S3 (read/write for avatars), Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "user_service" {
  name = "${var.resource_prefix}-${var.environment}-user-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:user-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "user-service" })
}

resource "aws_iam_role_policy" "user_service" {
  name = "${var.resource_prefix}-user-service-policy"
  role = aws_iam_role.user_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "S3AvatarReadWrite"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:ListBucket"
        ]
        Resource = var.avatars_bucket_name != "" ? [
          "arn:aws:s3:::${var.avatars_bucket_name}",
          "arn:aws:s3:::${var.avatars_bucket_name}/*"
        ] : [
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-avatars",
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-avatars/*"
        ]
        Condition = {
          StringLike = {
            "s3:prefix" = ["avatars/*", "profiles/*"]
          }
        }
      },
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/user-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 4. RIDE SERVICE
# Secrets Manager, CloudWatch, SQS (send/receive)
# ===========================================

resource "aws_iam_role" "ride_service" {
  name = "${var.resource_prefix}-${var.environment}-ride-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:ride-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "ride-service" })
}

resource "aws_iam_role_policy" "ride_service" {
  name = "${var.resource_prefix}-ride-service-policy"
  role = aws_iam_role.ride_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/ride-service/*"
      }),
      {
        Sid    = "SQSSendReceive"
        Effect = "Allow"
        Action = [
          "sqs:SendMessage",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:GetQueueUrl"
        ]
        Resource = length(var.ride_queue_arns) > 0 ? var.ride_queue_arns : [
          "arn:aws:sqs:${local.region}:${local.account_id}:${var.resource_prefix}-${var.environment}-ride-*"
        ]
      },
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 5. DRIVER SERVICE
# Secrets Manager, CloudWatch, Kinesis (put for location)
# ===========================================

resource "aws_iam_role" "driver_service" {
  name = "${var.resource_prefix}-${var.environment}-driver-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:driver-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "driver-service" })
}

resource "aws_iam_role_policy" "driver_service" {
  name = "${var.resource_prefix}-driver-service-policy"
  role = aws_iam_role.driver_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/driver-service/*"
      }),
      {
        Sid    = "KinesisPutLocation"
        Effect = "Allow"
        Action = [
          "kinesis:PutRecord",
          "kinesis:PutRecords",
          "kinesis:DescribeStream"
        ]
        Resource = var.driver_location_stream_arn != "" ? var.driver_location_stream_arn : "arn:aws:kinesis:${local.region}:${local.account_id}:stream/${var.resource_prefix}-${var.environment}-driver-location"
      },
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 6. PAYMENT SERVICE
# Secrets Manager, CloudWatch, SQS
# ===========================================

resource "aws_iam_role" "payment_service" {
  name = "${var.resource_prefix}-${var.environment}-payment-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:payment-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "payment-service" })
}

resource "aws_iam_role_policy" "payment_service" {
  name = "${var.resource_prefix}-payment-service-policy"
  role = aws_iam_role.payment_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/payment-service/*"
      }),
      {
        Sid    = "SQSPaymentQueues"
        Effect = "Allow"
        Action = [
          "sqs:SendMessage",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:GetQueueUrl"
        ]
        Resource = length(var.payment_queue_arns) > 0 ? var.payment_queue_arns : [
          "arn:aws:sqs:${local.region}:${local.account_id}:${var.resource_prefix}-${var.environment}-payment-*"
        ]
      },
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 7. NOTIFICATION SERVICE
# SES (send), SNS (publish), Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "notification_service" {
  name = "${var.resource_prefix}-${var.environment}-notification-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:notification-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "notification-service" })
}

resource "aws_iam_role_policy" "notification_service" {
  name = "${var.resource_prefix}-notification-service-policy"
  role = aws_iam_role.notification_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SESSendNotifications"
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail",
          "ses:SendTemplatedEmail",
          "ses:SendBulkTemplatedEmail"
        ]
        Resource = var.ses_identity_arn != "" ? var.ses_identity_arn : "arn:aws:ses:${local.region}:${local.account_id}:identity/*"
      },
      {
        Sid    = "SNSPublishNotifications"
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = length(var.notification_topic_arns) > 0 ? var.notification_topic_arns : [
          "arn:aws:sns:${local.region}:${local.account_id}:${var.resource_prefix}-${var.environment}-notifications-*"
        ]
      },
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/notification-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 8. MATCHING SERVICE
# Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "matching_service" {
  name = "${var.resource_prefix}-${var.environment}-matching-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:matching-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "matching-service" })
}

resource "aws_iam_role_policy" "matching_service" {
  name = "${var.resource_prefix}-matching-service-policy"
  role = aws_iam_role.matching_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/matching-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 9. PRICING SERVICE
# Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "pricing_service" {
  name = "${var.resource_prefix}-${var.environment}-pricing-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:pricing-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "pricing-service" })
}

resource "aws_iam_role_policy" "pricing_service" {
  name = "${var.resource_prefix}-pricing-service-policy"
  role = aws_iam_role.pricing_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/pricing-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 10. ANALYTICS SERVICE
# OpenSearch (read/write), S3 (read), Kinesis (get), CloudWatch
# ===========================================

resource "aws_iam_role" "analytics_service" {
  name = "${var.resource_prefix}-${var.environment}-analytics-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:analytics-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "analytics-service" })
}

resource "aws_iam_role_policy" "analytics_service" {
  name = "${var.resource_prefix}-analytics-service-policy"
  role = aws_iam_role.analytics_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "OpenSearchReadWrite"
        Effect = "Allow"
        Action = [
          "es:ESHttpGet",
          "es:ESHttpHead",
          "es:ESHttpPost",
          "es:ESHttpPut",
          "es:ESHttpDelete",
          "es:DescribeElasticsearchDomain",
          "es:DescribeDomain"
        ]
        Resource = var.opensearch_domain_arn != "" ? [
          var.opensearch_domain_arn,
          "${var.opensearch_domain_arn}/*"
        ] : [
          "arn:aws:es:${local.region}:${local.account_id}:domain/${var.resource_prefix}-${var.environment}-analytics",
          "arn:aws:es:${local.region}:${local.account_id}:domain/${var.resource_prefix}-${var.environment}-analytics/*"
        ]
      },
      {
        Sid    = "S3AnalyticsRead"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:ListBucket"
        ]
        Resource = var.analytics_bucket_name != "" ? [
          "arn:aws:s3:::${var.analytics_bucket_name}",
          "arn:aws:s3:::${var.analytics_bucket_name}/*"
        ] : [
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-analytics",
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-analytics/*"
        ]
      },
      {
        Sid    = "KinesisGetRecords"
        Effect = "Allow"
        Action = [
          "kinesis:GetRecords",
          "kinesis:GetShardIterator",
          "kinesis:DescribeStream",
          "kinesis:DescribeStreamSummary",
          "kinesis:ListShards",
          "kinesis:SubscribeToShard"
        ]
        Resource = var.analytics_stream_arn != "" ? var.analytics_stream_arn : "arn:aws:kinesis:${local.region}:${local.account_id}:stream/${var.resource_prefix}-${var.environment}-analytics-*"
      },
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 11. BILLING SERVICE (subscription-service)
# Secrets Manager, CloudWatch, SQS
# ===========================================

resource "aws_iam_role" "billing_service" {
  name = "${var.resource_prefix}-${var.environment}-billing-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:billing-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "billing-service" })
}

resource "aws_iam_role_policy" "billing_service" {
  name = "${var.resource_prefix}-billing-service-policy"
  role = aws_iam_role.billing_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/billing-service/*"
      }),
      {
        Sid    = "SQSBillingQueues"
        Effect = "Allow"
        Action = [
          "sqs:SendMessage",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:GetQueueUrl"
        ]
        Resource = length(var.billing_queue_arns) > 0 ? var.billing_queue_arns : [
          "arn:aws:sqs:${local.region}:${local.account_id}:${var.resource_prefix}-${var.environment}-billing-*"
        ]
      },
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 12. TENANT SERVICE
# Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "tenant_service" {
  name = "${var.resource_prefix}-${var.environment}-tenant-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:tenant-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "tenant-service" })
}

resource "aws_iam_role_policy" "tenant_service" {
  name = "${var.resource_prefix}-tenant-service-policy"
  role = aws_iam_role.tenant_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/tenant-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 13. ONBOARDING SERVICE
# Secrets Manager, SES, CloudWatch
# ===========================================

resource "aws_iam_role" "onboarding_service" {
  name = "${var.resource_prefix}-${var.environment}-onboarding-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:onboarding-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "onboarding-service" })
}

resource "aws_iam_role_policy" "onboarding_service" {
  name = "${var.resource_prefix}-onboarding-service-policy"
  role = aws_iam_role.onboarding_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/onboarding-service/*"
      }),
      {
        Sid    = "SESSendOnboardingEmail"
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail",
          "ses:SendTemplatedEmail"
        ]
        Resource = var.ses_identity_arn != "" ? var.ses_identity_arn : "arn:aws:ses:${local.region}:${local.account_id}:identity/*"
        Condition = {
          StringEquals = {
            "ses:FromAddress" = "onboarding@${var.resource_prefix}.com"
          }
        }
      },
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 14. SAAS ADMIN SERVICE
# Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "saas_admin_service" {
  name = "${var.resource_prefix}-${var.environment}-saas-admin-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:saas-admin-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "saas-admin-service" })
}

resource "aws_iam_role_policy" "saas_admin_service" {
  name = "${var.resource_prefix}-saas-admin-service-policy"
  role = aws_iam_role.saas_admin_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/saas-admin-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 15. FRAUD SERVICE
# Secrets Manager, CloudWatch, SQS
# ===========================================

resource "aws_iam_role" "fraud_service" {
  name = "${var.resource_prefix}-${var.environment}-fraud-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:fraud-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "fraud-service" })
}

resource "aws_iam_role_policy" "fraud_service" {
  name = "${var.resource_prefix}-fraud-service-policy"
  role = aws_iam_role.fraud_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/fraud-service/*"
      }),
      {
        Sid    = "SQSFraudQueues"
        Effect = "Allow"
        Action = [
          "sqs:SendMessage",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:GetQueueUrl"
        ]
        Resource = length(var.fraud_queue_arns) > 0 ? var.fraud_queue_arns : [
          "arn:aws:sqs:${local.region}:${local.account_id}:${var.resource_prefix}-${var.environment}-fraud-*"
        ]
      },
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 16. ADMIN SERVICE
# S3 (read), Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "admin_service" {
  name = "${var.resource_prefix}-${var.environment}-admin-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:admin-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "admin-service" })
}

resource "aws_iam_role_policy" "admin_service" {
  name = "${var.resource_prefix}-admin-service-policy"
  role = aws_iam_role.admin_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "S3AdminReportsRead"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:ListBucket"
        ]
        Resource = var.admin_reports_bucket_name != "" ? [
          "arn:aws:s3:::${var.admin_reports_bucket_name}",
          "arn:aws:s3:::${var.admin_reports_bucket_name}/*"
        ] : [
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-admin-reports",
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-admin-reports/*"
        ]
      },
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/admin-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 17. AI SERVICE
# Bedrock (invoke), S3 (read/write), Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "ai_service" {
  name = "${var.resource_prefix}-${var.environment}-ai-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:ai-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "ai-service" })
}

resource "aws_iam_role_policy" "ai_service" {
  name = "${var.resource_prefix}-ai-service-policy"
  role = aws_iam_role.ai_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "BedrockInvokeModels"
        Effect = "Allow"
        Action = [
          "bedrock:InvokeModel",
          "bedrock:InvokeModelWithResponseStream"
        ]
        Resource = "arn:aws:bedrock:${local.region}::foundation-model/*"
      },
      {
        Sid    = "S3AIModelsReadWrite"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:ListBucket",
          "s3:DeleteObject"
        ]
        Resource = var.ai_models_bucket_name != "" ? [
          "arn:aws:s3:::${var.ai_models_bucket_name}",
          "arn:aws:s3:::${var.ai_models_bucket_name}/*"
        ] : [
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-ai-models",
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-ai-models/*"
        ]
      },
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/ai-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}

# ===========================================
# 18. MARKETING SERVICE
# SES, SNS, S3, Secrets Manager, CloudWatch
# ===========================================

resource "aws_iam_role" "marketing_service" {
  name = "${var.resource_prefix}-${var.environment}-marketing-service-irsa"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.namespace}:marketing-service-sa"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Service = "marketing-service" })
}

resource "aws_iam_role_policy" "marketing_service" {
  name = "${var.resource_prefix}-marketing-service-policy"
  role = aws_iam_role.marketing_service.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SESMarketingEmail"
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail",
          "ses:SendTemplatedEmail",
          "ses:SendBulkTemplatedEmail"
        ]
        Resource = var.ses_identity_arn != "" ? var.ses_identity_arn : "arn:aws:ses:${local.region}:${local.account_id}:identity/*"
        Condition = {
          StringEquals = {
            "ses:FromAddress" = "marketing@${var.resource_prefix}.com"
          }
        }
      },
      {
        Sid    = "SNSPublishCampaigns"
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = length(var.marketing_topic_arns) > 0 ? var.marketing_topic_arns : [
          "arn:aws:sns:${local.region}:${local.account_id}:${var.resource_prefix}-${var.environment}-marketing-*"
        ]
      },
      {
        Sid    = "S3MarketingAssets"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:ListBucket",
          "s3:DeleteObject"
        ]
        Resource = var.marketing_assets_bucket_name != "" ? [
          "arn:aws:s3:::${var.marketing_assets_bucket_name}",
          "arn:aws:s3:::${var.marketing_assets_bucket_name}/*"
        ] : [
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-marketing-assets",
          "arn:aws:s3:::${var.resource_prefix}-${var.environment}-marketing-assets/*"
        ]
      },
      merge(local.secrets_read_statement, {
        Resource = "${local.secrets_arn_prefix}/marketing-service/*"
      }),
      local.cloudwatch_write_statement,
      local.cloudwatch_logs_statement,
    ]
  })
}
