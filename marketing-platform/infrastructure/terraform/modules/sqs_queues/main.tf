################################################################################
# SQS Queues Module - Marketing Platform
# AWS-native SQS queues with DLQ, encryption, and FIFO support
################################################################################

locals {
  # Separate standard and FIFO queues for different handling
  standard_queues = { for k, v in var.queues : k => v if !lookup(v, "fifo", false) }
  fifo_queues     = { for k, v in var.queues : k => v if lookup(v, "fifo", false) }

  # Build queue names with proper suffixes
  queue_names = {
    for k, v in var.queues : k => lookup(v, "fifo", false) ? "${var.name_prefix}-${k}.fifo" : "${var.name_prefix}-${k}"
  }

  # Build DLQ names
  dlq_names = {
    for k, v in var.queues : k => lookup(v, "fifo", false) ? "${var.name_prefix}-${k}-dlq.fifo" : "${var.name_prefix}-${k}-dlq"
    if lookup(v, "dlq_enabled", true)
  }

  # Queues that need DLQs
  queues_with_dlq = { for k, v in var.queues : k => v if lookup(v, "dlq_enabled", true) }
}

################################################################################
# Dead Letter Queues (created first for redrive policy reference)
################################################################################

# Standard DLQs
resource "aws_sqs_queue" "dlq_standard" {
  for_each = { for k, v in local.queues_with_dlq : k => v if !lookup(v, "fifo", false) }

  name = local.dlq_names[each.key]

  # DLQ retention is typically longer than main queue
  message_retention_seconds = min(
    lookup(each.value, "dlq_message_retention", 1209600), # Default 14 days
    1209600                                                # Max 14 days
  )

  visibility_timeout_seconds = lookup(each.value, "visibility_timeout", 30)

  # KMS encryption
  kms_master_key_id                 = var.kms_key_arn
  kms_data_key_reuse_period_seconds = 300

  # SQS managed encryption as fallback
  sqs_managed_sse_enabled = var.kms_key_arn == null ? true : false

  tags = merge(
    var.tags,
    {
      Name        = local.dlq_names[each.key]
      QueueType   = "dlq"
      MainQueue   = local.queue_names[each.key]
      Environment = lookup(var.tags, "Environment", "production")
    }
  )
}

# FIFO DLQs
resource "aws_sqs_queue" "dlq_fifo" {
  for_each = { for k, v in local.queues_with_dlq : k => v if lookup(v, "fifo", false) }

  name       = local.dlq_names[each.key]
  fifo_queue = true

  # FIFO-specific settings
  content_based_deduplication = lookup(each.value, "content_based_deduplication", true)

  # DLQ retention is typically longer than main queue
  message_retention_seconds = min(
    lookup(each.value, "dlq_message_retention", 1209600), # Default 14 days
    1209600                                                # Max 14 days
  )

  visibility_timeout_seconds = lookup(each.value, "visibility_timeout", 30)

  # KMS encryption
  kms_master_key_id                 = var.kms_key_arn
  kms_data_key_reuse_period_seconds = 300

  # SQS managed encryption as fallback
  sqs_managed_sse_enabled = var.kms_key_arn == null ? true : false

  tags = merge(
    var.tags,
    {
      Name        = local.dlq_names[each.key]
      QueueType   = "dlq-fifo"
      MainQueue   = local.queue_names[each.key]
      Environment = lookup(var.tags, "Environment", "production")
    }
  )
}

################################################################################
# Main Queues - Standard
################################################################################

resource "aws_sqs_queue" "standard" {
  for_each = local.standard_queues

  name = local.queue_names[each.key]

  # Message handling configuration
  visibility_timeout_seconds = lookup(each.value, "visibility_timeout", 30)
  message_retention_seconds  = lookup(each.value, "message_retention", 345600) # Default 4 days
  delay_seconds              = lookup(each.value, "delay_seconds", 0)
  max_message_size           = lookup(each.value, "max_message_size", 262144) # 256 KB
  receive_wait_time_seconds  = lookup(each.value, "receive_wait_time", 20)    # Long polling

  # KMS encryption
  kms_master_key_id                 = var.kms_key_arn
  kms_data_key_reuse_period_seconds = 300

  # SQS managed encryption as fallback
  sqs_managed_sse_enabled = var.kms_key_arn == null ? true : false

  # Redrive policy (DLQ configuration)
  redrive_policy = lookup(each.value, "dlq_enabled", true) ? jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq_standard[each.key].arn
    maxReceiveCount     = lookup(each.value, "max_receive_count", 3)
  }) : null

  tags = merge(
    var.tags,
    {
      Name        = local.queue_names[each.key]
      QueueType   = "standard"
      Service     = each.key
      Environment = lookup(var.tags, "Environment", "production")
    }
  )
}

################################################################################
# Main Queues - FIFO
################################################################################

resource "aws_sqs_queue" "fifo" {
  for_each = local.fifo_queues

  name       = local.queue_names[each.key]
  fifo_queue = true

  # FIFO-specific settings
  content_based_deduplication = lookup(each.value, "content_based_deduplication", true)
  deduplication_scope         = lookup(each.value, "deduplication_scope", "messageGroup")
  fifo_throughput_limit       = lookup(each.value, "fifo_throughput_limit", "perMessageGroupId")

  # Message handling configuration
  visibility_timeout_seconds = lookup(each.value, "visibility_timeout", 30)
  message_retention_seconds  = lookup(each.value, "message_retention", 345600) # Default 4 days
  delay_seconds              = lookup(each.value, "delay_seconds", 0)
  max_message_size           = lookup(each.value, "max_message_size", 262144) # 256 KB
  receive_wait_time_seconds  = lookup(each.value, "receive_wait_time", 20)    # Long polling

  # KMS encryption
  kms_master_key_id                 = var.kms_key_arn
  kms_data_key_reuse_period_seconds = 300

  # SQS managed encryption as fallback
  sqs_managed_sse_enabled = var.kms_key_arn == null ? true : false

  # Redrive policy (DLQ configuration)
  redrive_policy = lookup(each.value, "dlq_enabled", true) ? jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq_fifo[each.key].arn
    maxReceiveCount     = lookup(each.value, "max_receive_count", 3)
  }) : null

  tags = merge(
    var.tags,
    {
      Name        = local.queue_names[each.key]
      QueueType   = "fifo"
      Service     = each.key
      Environment = lookup(var.tags, "Environment", "production")
    }
  )
}

################################################################################
# Redrive Allow Policies (allow main queues to use DLQs)
################################################################################

resource "aws_sqs_queue_redrive_allow_policy" "dlq_standard" {
  for_each = { for k, v in local.queues_with_dlq : k => v if !lookup(v, "fifo", false) }

  queue_url = aws_sqs_queue.dlq_standard[each.key].id

  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.standard[each.key].arn]
  })
}

resource "aws_sqs_queue_redrive_allow_policy" "dlq_fifo" {
  for_each = { for k, v in local.queues_with_dlq : k => v if lookup(v, "fifo", false) }

  queue_url = aws_sqs_queue.dlq_fifo[each.key].id

  redrive_allow_policy = jsonencode({
    redrivePermission = "byQueue"
    sourceQueueArns   = [aws_sqs_queue.fifo[each.key].arn]
  })
}

################################################################################
# Queue Policies (optional - for cross-account or service access)
################################################################################

resource "aws_sqs_queue_policy" "standard" {
  for_each = { for k, v in local.standard_queues : k => v if lookup(v, "policy_enabled", false) }

  queue_url = aws_sqs_queue.standard[each.key].id

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "${local.queue_names[each.key]}-policy"
    Statement = [
      {
        Sid       = "AllowSameAccountAccess"
        Effect    = "Allow"
        Principal = { AWS = "*" }
        Action = [
          "sqs:SendMessage",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes"
        ]
        Resource = aws_sqs_queue.standard[each.key].arn
        Condition = {
          StringEquals = {
            "aws:PrincipalAccount" = data.aws_caller_identity.current.account_id
          }
        }
      }
    ]
  })
}

resource "aws_sqs_queue_policy" "fifo" {
  for_each = { for k, v in local.fifo_queues : k => v if lookup(v, "policy_enabled", false) }

  queue_url = aws_sqs_queue.fifo[each.key].id

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "${local.queue_names[each.key]}-policy"
    Statement = [
      {
        Sid       = "AllowSameAccountAccess"
        Effect    = "Allow"
        Principal = { AWS = "*" }
        Action = [
          "sqs:SendMessage",
          "sqs:ReceiveMessage",
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes"
        ]
        Resource = aws_sqs_queue.fifo[each.key].arn
        Condition = {
          StringEquals = {
            "aws:PrincipalAccount" = data.aws_caller_identity.current.account_id
          }
        }
      }
    ]
  })
}

################################################################################
# Data Sources
################################################################################

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}
