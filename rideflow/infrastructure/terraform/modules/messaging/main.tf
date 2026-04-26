# ===========================================
# RideFlow Messaging Module (AWS SQS, SNS, Kinesis)
# ===========================================

# Customer-managed KMS key for messaging encryption
resource "aws_kms_key" "messaging" {
  count                   = var.create_kms_key ? 1 : 0
  description             = "Customer-managed KMS key for ${var.resource_prefix} messaging encryption"
  deletion_window_in_days = var.kms_key_deletion_window
  enable_key_rotation     = var.enable_kms_key_rotation

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "Enable IAM User Permissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "Allow SNS to use the key"
        Effect = "Allow"
        Principal = {
          Service = "sns.amazonaws.com"
        }
        Action = [
          "kms:GenerateDataKey*",
          "kms:Decrypt"
        ]
        Resource = "*"
      },
      {
        Sid    = "Allow Kinesis to use the key"
        Effect = "Allow"
        Principal = {
          Service = "kinesis.amazonaws.com"
        }
        Action = [
          "kms:GenerateDataKey*",
          "kms:Decrypt"
        ]
        Resource = "*"
      },
      {
        Sid    = "Allow SQS to use the key"
        Effect = "Allow"
        Principal = {
          Service = "sqs.amazonaws.com"
        }
        Action = [
          "kms:GenerateDataKey*",
          "kms:Decrypt"
        ]
        Resource = "*"
      }
    ]
  })

  tags = var.tags
}

resource "aws_kms_alias" "messaging" {
  count         = var.create_kms_key ? 1 : 0
  name          = "alias/${var.resource_prefix}-messaging"
  target_key_id = aws_kms_key.messaging[0].key_id
}

data "aws_caller_identity" "current" {}

locals {
  kms_key_id = var.create_kms_key ? aws_kms_key.messaging[0].arn : (var.kms_key_arn != "" ? var.kms_key_arn : null)
}

resource "aws_sqs_queue" "ride_requests" {
  name                       = "${var.resource_prefix}-ride-requests"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = 86400
  receive_wait_time_seconds  = 10
  visibility_timeout_seconds = 30
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.ride_requests_dlq.arn
    maxReceiveCount     = 3
  })

  tags = var.tags
}

resource "aws_sqs_queue" "ride_requests_dlq" {
  name                      = "${var.resource_prefix}-ride-requests-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
  tags                      = var.tags
}

resource "aws_sqs_queue" "notifications" {
  name                       = "${var.resource_prefix}-notifications"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = 86400
  receive_wait_time_seconds  = 10
  visibility_timeout_seconds = 30
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.notifications_dlq.arn
    maxReceiveCount     = 3
  })

  tags = var.tags
}

resource "aws_sqs_queue" "notifications_dlq" {
  name                      = "${var.resource_prefix}-notifications-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
  tags                      = var.tags
}

resource "aws_sqs_queue" "payments" {
  name                       = "${var.resource_prefix}-payments"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = 86400
  receive_wait_time_seconds  = 10
  visibility_timeout_seconds = 60
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.payments_dlq.arn
    maxReceiveCount     = 5
  })

  tags = var.tags
}

resource "aws_sqs_queue" "payments_dlq" {
  name                      = "${var.resource_prefix}-payments-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true
  tags                      = var.tags
}

resource "aws_sns_topic" "ride_events" {
  name              = "${var.resource_prefix}-ride-events"
  kms_master_key_id = local.kms_key_id
  tags              = var.tags
}

resource "aws_sns_topic" "driver_events" {
  name              = "${var.resource_prefix}-driver-events"
  kms_master_key_id = local.kms_key_id
  tags              = var.tags
}

resource "aws_sns_topic" "payment_events" {
  name              = "${var.resource_prefix}-payment-events"
  kms_master_key_id = local.kms_key_id
  tags              = var.tags
}

resource "aws_sns_topic_subscription" "ride_events_to_notifications" {
  topic_arn = aws_sns_topic.ride_events.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.notifications.arn
}

resource "aws_sqs_queue_policy" "notifications_policy" {
  queue_url = aws_sqs_queue.notifications.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "sns.amazonaws.com" }
      Action    = "sqs:SendMessage"
      Resource  = aws_sqs_queue.notifications.arn
      Condition = { ArnEquals = { "aws:SourceArn" = aws_sns_topic.ride_events.arn } }
    }]
  })
}

resource "aws_kinesis_stream" "location_tracking" {
  name             = "${var.resource_prefix}-location-tracking"
  shard_count      = var.environment == "prod" ? 4 : 1
  retention_period = 24
  encryption_type  = "KMS"
  kms_key_id       = local.kms_key_id
  stream_mode_details { stream_mode = "PROVISIONED" }
  tags = var.tags
}

resource "aws_kinesis_stream" "analytics_events" {
  name             = "${var.resource_prefix}-analytics-events"
  shard_count      = var.environment == "prod" ? 2 : 1
  retention_period = 48
  encryption_type  = "KMS"
  kms_key_id       = local.kms_key_id
  stream_mode_details { stream_mode = "PROVISIONED" }
  tags = var.tags
}

resource "aws_cloudwatch_event_bus" "main" {
  name = "${var.resource_prefix}-events"
  tags = var.tags
}
