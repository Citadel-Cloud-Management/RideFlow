# ===========================================
# RideFlow SNS Module
# AWS Simple Notification Service Topics, Subscriptions, and Policies
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "sns"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# SNS TOPICS
# ===========================================

resource "aws_sns_topic" "ride_events" {
  name              = "${var.resource_prefix}-ride-events"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"

  delivery_policy = jsonencode({
    http = {
      defaultHealthyRetryPolicy = {
        minDelayTarget     = 20
        maxDelayTarget     = 20
        numRetries         = 3
        numMaxDelayRetries = 0
        numNoDelayRetries  = 0
        numMinDelayRetries = 0
        backoffFunction    = "linear"
      }
      disableSubscriptionOverrides = false
    }
  })

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-ride-events"
    Purpose = "Ride lifecycle events"
  })
}

resource "aws_sns_topic" "driver_events" {
  name              = "${var.resource_prefix}-driver-events"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-driver-events"
    Purpose = "Driver status and location events"
  })
}

resource "aws_sns_topic" "payment_events" {
  name              = "${var.resource_prefix}-payment-events"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-payment-events"
    Purpose = "Payment processing events"
  })
}

resource "aws_sns_topic" "notifications" {
  name              = "${var.resource_prefix}-user-notifications"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-user-notifications"
    Purpose = "User push notifications and alerts"
  })
}

resource "aws_sns_topic" "alerts" {
  name              = "${var.resource_prefix}-system-alerts"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-system-alerts"
    Purpose = "System monitoring and alerts"
  })
}

resource "aws_sns_topic" "dead_letter" {
  name              = "${var.resource_prefix}-dlq-alerts"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-dlq-alerts"
    Purpose = "Dead letter queue alerts"
  })
}

# ===========================================
# SNS TOPIC POLICIES
# ===========================================

resource "aws_sns_topic_policy" "ride_events" {
  arn = aws_sns_topic.ride_events.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "RideEventsPolicy"
    Statement = [
      {
        Sid    = "AllowAccountPublish"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.ride_events.arn
      },
      {
        Sid    = "AllowEventBridgePublish"
        Effect = "Allow"
        Principal = {
          Service = "events.amazonaws.com"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.ride_events.arn
      },
      {
        Sid    = "AllowLambdaPublish"
        Effect = "Allow"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.ride_events.arn
        Condition = {
          ArnLike = {
            "aws:SourceArn" = "arn:aws:lambda:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:function:*"
          }
        }
      }
    ]
  })
}

resource "aws_sns_topic_policy" "alerts" {
  arn = aws_sns_topic.alerts.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "AlertsPolicy"
    Statement = [
      {
        Sid    = "AllowCloudWatchAlarms"
        Effect = "Allow"
        Principal = {
          Service = "cloudwatch.amazonaws.com"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.alerts.arn
      },
      {
        Sid    = "AllowBudgetsAlerts"
        Effect = "Allow"
        Principal = {
          Service = "budgets.amazonaws.com"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.alerts.arn
      },
      {
        Sid    = "AllowAccountPublish"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.alerts.arn
      }
    ]
  })
}

# ===========================================
# SNS SUBSCRIPTIONS
# ===========================================

resource "aws_sns_topic_subscription" "ride_events_to_sqs" {
  count     = var.ride_events_sqs_arn != "" ? 1 : 0
  topic_arn = aws_sns_topic.ride_events.arn
  protocol  = "sqs"
  endpoint  = var.ride_events_sqs_arn

  raw_message_delivery = true

  filter_policy = jsonencode({
    event_type = ["ride_requested", "ride_accepted", "ride_started", "ride_completed", "ride_cancelled"]
  })
}

resource "aws_sns_topic_subscription" "driver_events_to_sqs" {
  count     = var.driver_events_sqs_arn != "" ? 1 : 0
  topic_arn = aws_sns_topic.driver_events.arn
  protocol  = "sqs"
  endpoint  = var.driver_events_sqs_arn

  raw_message_delivery = true
}

resource "aws_sns_topic_subscription" "payment_events_to_sqs" {
  count     = var.payment_events_sqs_arn != "" ? 1 : 0
  topic_arn = aws_sns_topic.payment_events.arn
  protocol  = "sqs"
  endpoint  = var.payment_events_sqs_arn

  raw_message_delivery = true
}

resource "aws_sns_topic_subscription" "alerts_email" {
  for_each = toset(var.alert_email_endpoints)

  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = each.value
}

resource "aws_sns_topic_subscription" "alerts_sms" {
  for_each = toset(var.alert_sms_endpoints)

  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "sms"
  endpoint  = each.value
}

# ===========================================
# SMS PREFERENCES (for SMS notifications)
# ===========================================

resource "aws_sns_sms_preferences" "main" {
  count = var.enable_sms_notifications ? 1 : 0

  default_sender_id                     = var.sms_sender_id
  default_sms_type                      = "Transactional"
  monthly_spend_limit                   = var.sms_monthly_spend_limit
  usage_report_s3_bucket                = var.sms_usage_report_bucket
  delivery_status_success_sampling_rate = 100
}

# ===========================================
# PLATFORM APPLICATIONS (for Mobile Push)
# ===========================================

resource "aws_sns_platform_application" "ios" {
  count = var.enable_mobile_push && var.apns_platform_credential != "" ? 1 : 0

  name                = "${var.resource_prefix}-ios-push"
  platform            = var.environment == "prod" ? "APNS" : "APNS_SANDBOX"
  platform_credential = var.apns_platform_credential
  platform_principal  = var.apns_platform_principal
}

resource "aws_sns_platform_application" "android" {
  count = var.enable_mobile_push && var.fcm_platform_credential != "" ? 1 : 0

  name                = "${var.resource_prefix}-android-push"
  platform            = "GCM"
  platform_credential = var.fcm_platform_credential
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}
