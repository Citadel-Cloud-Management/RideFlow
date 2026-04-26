# ===========================================
# RideFlow SQS Module
# AWS Simple Queue Service Queues, DLQs, and Policies
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "sqs"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# RIDE REQUESTS QUEUE
# ===========================================

resource "aws_sqs_queue" "ride_requests" {
  name                       = "${var.resource_prefix}-ride-requests"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = var.message_retention_seconds
  receive_wait_time_seconds  = var.receive_wait_time_seconds
  visibility_timeout_seconds = var.visibility_timeout_seconds
  sqs_managed_sse_enabled    = var.kms_key_arn == "" ? true : null
  kms_master_key_id          = var.kms_key_arn != "" ? var.kms_key_arn : null

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.ride_requests_dlq.arn
    maxReceiveCount     = var.max_receive_count
  })

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-ride-requests"
    Purpose = "Ride request processing queue"
  })
}

resource "aws_sqs_queue" "ride_requests_dlq" {
  name                      = "${var.resource_prefix}-ride-requests-dlq"
  message_retention_seconds = var.dlq_retention_seconds
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  kms_master_key_id         = var.kms_key_arn != "" ? var.kms_key_arn : null

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-ride-requests-dlq"
    Purpose = "Dead letter queue for ride requests"
  })
}

# ===========================================
# NOTIFICATIONS QUEUE
# ===========================================

resource "aws_sqs_queue" "notifications" {
  name                       = "${var.resource_prefix}-notifications"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = var.message_retention_seconds
  receive_wait_time_seconds  = var.receive_wait_time_seconds
  visibility_timeout_seconds = var.visibility_timeout_seconds
  sqs_managed_sse_enabled    = var.kms_key_arn == "" ? true : null
  kms_master_key_id          = var.kms_key_arn != "" ? var.kms_key_arn : null

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.notifications_dlq.arn
    maxReceiveCount     = var.max_receive_count
  })

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-notifications"
    Purpose = "User notification processing queue"
  })
}

resource "aws_sqs_queue" "notifications_dlq" {
  name                      = "${var.resource_prefix}-notifications-dlq"
  message_retention_seconds = var.dlq_retention_seconds
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  kms_master_key_id         = var.kms_key_arn != "" ? var.kms_key_arn : null

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-notifications-dlq"
    Purpose = "Dead letter queue for notifications"
  })
}

# ===========================================
# PAYMENTS QUEUE
# ===========================================

resource "aws_sqs_queue" "payments" {
  name                       = "${var.resource_prefix}-payments"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = var.message_retention_seconds
  receive_wait_time_seconds  = var.receive_wait_time_seconds
  visibility_timeout_seconds = 60  # Longer timeout for payment processing
  sqs_managed_sse_enabled    = var.kms_key_arn == "" ? true : null
  kms_master_key_id          = var.kms_key_arn != "" ? var.kms_key_arn : null

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.payments_dlq.arn
    maxReceiveCount     = 5  # More retries for payments
  })

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-payments"
    Purpose = "Payment processing queue"
  })
}

resource "aws_sqs_queue" "payments_dlq" {
  name                      = "${var.resource_prefix}-payments-dlq"
  message_retention_seconds = var.dlq_retention_seconds
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  kms_master_key_id         = var.kms_key_arn != "" ? var.kms_key_arn : null

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-payments-dlq"
    Purpose = "Dead letter queue for payments"
  })
}

# ===========================================
# DRIVER MATCHING QUEUE (FIFO)
# ===========================================

resource "aws_sqs_queue" "driver_matching" {
  name                        = "${var.resource_prefix}-driver-matching.fifo"
  fifo_queue                  = true
  content_based_deduplication = true
  deduplication_scope         = "messageGroup"
  fifo_throughput_limit       = "perMessageGroupId"
  delay_seconds               = 0
  max_message_size            = 262144
  message_retention_seconds   = var.message_retention_seconds
  receive_wait_time_seconds   = var.receive_wait_time_seconds
  visibility_timeout_seconds  = var.visibility_timeout_seconds
  sqs_managed_sse_enabled     = var.kms_key_arn == "" ? true : null
  kms_master_key_id           = var.kms_key_arn != "" ? var.kms_key_arn : null

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.driver_matching_dlq.arn
    maxReceiveCount     = var.max_receive_count
  })

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-driver-matching"
    Purpose = "FIFO queue for driver matching to ensure order"
  })
}

resource "aws_sqs_queue" "driver_matching_dlq" {
  name                      = "${var.resource_prefix}-driver-matching-dlq.fifo"
  fifo_queue                = true
  message_retention_seconds = var.dlq_retention_seconds
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  kms_master_key_id         = var.kms_key_arn != "" ? var.kms_key_arn : null

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-driver-matching-dlq"
    Purpose = "Dead letter queue for driver matching"
  })
}

# ===========================================
# ANALYTICS EVENTS QUEUE
# ===========================================

resource "aws_sqs_queue" "analytics" {
  name                       = "${var.resource_prefix}-analytics"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = var.message_retention_seconds
  receive_wait_time_seconds  = var.receive_wait_time_seconds
  visibility_timeout_seconds = 300  # Longer timeout for batch processing
  sqs_managed_sse_enabled    = var.kms_key_arn == "" ? true : null
  kms_master_key_id          = var.kms_key_arn != "" ? var.kms_key_arn : null

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.analytics_dlq.arn
    maxReceiveCount     = var.max_receive_count
  })

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-analytics"
    Purpose = "Analytics events processing queue"
  })
}

resource "aws_sqs_queue" "analytics_dlq" {
  name                      = "${var.resource_prefix}-analytics-dlq"
  message_retention_seconds = var.dlq_retention_seconds
  sqs_managed_sse_enabled   = var.kms_key_arn == "" ? true : null
  kms_master_key_id         = var.kms_key_arn != "" ? var.kms_key_arn : null

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-analytics-dlq"
    Purpose = "Dead letter queue for analytics"
  })
}

# ===========================================
# QUEUE POLICIES
# ===========================================

resource "aws_sqs_queue_policy" "ride_requests" {
  queue_url = aws_sqs_queue.ride_requests.id

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "RideRequestsQueuePolicy"
    Statement = [
      {
        Sid    = "AllowSNSMessages"
        Effect = "Allow"
        Principal = {
          Service = "sns.amazonaws.com"
        }
        Action   = "sqs:SendMessage"
        Resource = aws_sqs_queue.ride_requests.arn
        Condition = {
          ArnLike = {
            "aws:SourceArn" = "arn:aws:sns:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.resource_prefix}-*"
          }
        }
      },
      {
        Sid    = "AllowLambdaAccess"
        Effect = "Allow"
        Principal = {
          Service = "lambda.amazonaws.com"
        }
        Action = [
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes"
        ]
        Resource = aws_sqs_queue.ride_requests.arn
      }
    ]
  })
}

resource "aws_sqs_queue_policy" "notifications" {
  queue_url = aws_sqs_queue.notifications.id

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "NotificationsQueuePolicy"
    Statement = [
      {
        Sid    = "AllowSNSMessages"
        Effect = "Allow"
        Principal = {
          Service = "sns.amazonaws.com"
        }
        Action   = "sqs:SendMessage"
        Resource = aws_sqs_queue.notifications.arn
        Condition = {
          ArnLike = {
            "aws:SourceArn" = "arn:aws:sns:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.resource_prefix}-*"
          }
        }
      }
    ]
  })
}

resource "aws_sqs_queue_policy" "payments" {
  queue_url = aws_sqs_queue.payments.id

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "PaymentsQueuePolicy"
    Statement = [
      {
        Sid    = "AllowSNSMessages"
        Effect = "Allow"
        Principal = {
          Service = "sns.amazonaws.com"
        }
        Action   = "sqs:SendMessage"
        Resource = aws_sqs_queue.payments.arn
        Condition = {
          ArnLike = {
            "aws:SourceArn" = "arn:aws:sns:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:${var.resource_prefix}-*"
          }
        }
      }
    ]
  })
}

# ===========================================
# CLOUDWATCH ALARMS FOR DLQ MONITORING
# ===========================================

resource "aws_cloudwatch_metric_alarm" "ride_requests_dlq" {
  alarm_name          = "${var.resource_prefix}-ride-requests-dlq-messages"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "ApproximateNumberOfMessagesVisible"
  namespace           = "AWS/SQS"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alert when messages appear in ride requests DLQ"
  treat_missing_data  = "notBreaching"

  dimensions = {
    QueueName = aws_sqs_queue.ride_requests_dlq.name
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "payments_dlq" {
  alarm_name          = "${var.resource_prefix}-payments-dlq-messages"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "ApproximateNumberOfMessagesVisible"
  namespace           = "AWS/SQS"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alert when messages appear in payments DLQ"
  treat_missing_data  = "notBreaching"

  dimensions = {
    QueueName = aws_sqs_queue.payments_dlq.name
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}
