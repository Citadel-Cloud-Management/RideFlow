# ===========================================
# RideFlow Messaging Module (AWS SQS, SNS, Kinesis)
# ===========================================

# SQS Queue for ride requests
resource "aws_sqs_queue" "ride_requests" {
  name                       = "${var.resource_prefix}-ride-requests"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = 86400
  receive_wait_time_seconds  = 10
  visibility_timeout_seconds = 30

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.ride_requests_dlq.arn
    maxReceiveCount     = 3
  })

  sqs_managed_sse_enabled = true

  tags = var.tags
}

resource "aws_sqs_queue" "ride_requests_dlq" {
  name                      = "${var.resource_prefix}-ride-requests-dlq"
  message_retention_seconds = 1209600 # 14 days

  sqs_managed_sse_enabled = true

  tags = var.tags
}

# SQS Queue for notifications
resource "aws_sqs_queue" "notifications" {
  name                       = "${var.resource_prefix}-notifications"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = 86400
  receive_wait_time_seconds  = 10
  visibility_timeout_seconds = 30

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.notifications_dlq.arn
    maxReceiveCount     = 3
  })

  sqs_managed_sse_enabled = true

  tags = var.tags
}

resource "aws_sqs_queue" "notifications_dlq" {
  name                      = "${var.resource_prefix}-notifications-dlq"
  message_retention_seconds = 1209600

  sqs_managed_sse_enabled = true

  tags = var.tags
}

# SQS Queue for payments
resource "aws_sqs_queue" "payments" {
  name                       = "${var.resource_prefix}-payments"
  delay_seconds              = 0
  max_message_size           = 262144
  message_retention_seconds  = 86400
  receive_wait_time_seconds  = 10
  visibility_timeout_seconds = 60

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.payments_dlq.arn
    maxReceiveCount     = 5
  })

  sqs_managed_sse_enabled = true

  tags = var.tags
}

resource "aws_sqs_queue" "payments_dlq" {
  name                      = "${var.resource_prefix}-payments-dlq"
  message_retention_seconds = 1209600

  sqs_managed_sse_enabled = true

  tags = var.tags
}

# SNS Topic for ride events
resource "aws_sns_topic" "ride_events" {
  name = "${var.resource_prefix}-ride-events"

  kms_master_key_id = "alias/aws/sns"

  tags = var.tags
}

# SNS Topic for driver events
resource "aws_sns_topic" "driver_events" {
  name = "${var.resource_prefix}-driver-events"

  kms_master_key_id = "alias/aws/sns"

  tags = var.tags
}

# SNS Topic for payment events
resource "aws_sns_topic" "payment_events" {
  name = "${var.resource_prefix}-payment-events"

  kms_master_key_id = "alias/aws/sns"

  tags = var.tags
}

# SNS Subscriptions to SQS
resource "aws_sns_topic_subscription" "ride_events_to_notifications" {
  topic_arn = aws_sns_topic.ride_events.arn
  protocol  = "sqs"
  endpoint  = aws_sqs_queue.notifications.arn
}

resource "aws_sqs_queue_policy" "notifications_policy" {
  queue_url = aws_sqs_queue.notifications.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "sns.amazonaws.com"
        }
        Action   = "sqs:SendMessage"
        Resource = aws_sqs_queue.notifications.arn
        Condition = {
          ArnEquals = {
            "aws:SourceArn" = aws_sns_topic.ride_events.arn
          }
        }
      }
    ]
  })
}

# Kinesis Data Stream for real-time location tracking
resource "aws_kinesis_stream" "location_tracking" {
  name             = "${var.resource_prefix}-location-tracking"
  shard_count      = var.environment == "prod" ? 4 : 1
  retention_period = 24

  stream_mode_details {
    stream_mode = "PROVISIONED"
  }

  encryption_type = "KMS"
  kms_key_id      = "alias/aws/kinesis"

  tags = var.tags
}

# Kinesis Data Stream for analytics events
resource "aws_kinesis_stream" "analytics_events" {
  name             = "${var.resource_prefix}-analytics-events"
  shard_count      = var.environment == "prod" ? 2 : 1
  retention_period = 48

  stream_mode_details {
    stream_mode = "PROVISIONED"
  }

  encryption_type = "KMS"
  kms_key_id      = "alias/aws/kinesis"

  tags = var.tags
}

# EventBridge for scheduled events
resource "aws_cloudwatch_event_bus" "main" {
  name = "${var.resource_prefix}-events"

  tags = var.tags
}

# EventBridge rule for ride cleanup (example scheduled task)
resource "aws_cloudwatch_event_rule" "ride_cleanup" {
  name                = "${var.resource_prefix}-ride-cleanup"
  description         = "Cleanup stale ride requests"
  schedule_expression = "rate(15 minutes)"
  event_bus_name      = "default"

  tags = var.tags
}
