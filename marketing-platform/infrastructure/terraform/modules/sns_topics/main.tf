################################################################################
# SNS Topics Module
# AWS-native SNS topics for marketing SaaS platform event notifications
################################################################################

locals {
  # Create a map from the topics list for use with for_each
  topics_map = { for topic in var.topics : topic => topic }
}

################################################################################
# SNS Topics
################################################################################

resource "aws_sns_topic" "this" {
  for_each = local.topics_map

  name = "${var.name_prefix}-${each.value}"

  # KMS encryption for messages at rest
  kms_master_key_id = var.kms_key_arn

  # Delivery status logging configuration
  application_success_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  application_failure_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  application_success_feedback_sample_rate = var.enable_delivery_logging ? var.success_feedback_sample_rate : null

  http_success_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  http_failure_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  http_success_feedback_sample_rate = var.enable_delivery_logging ? var.success_feedback_sample_rate : null

  lambda_success_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  lambda_failure_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  lambda_success_feedback_sample_rate = var.enable_delivery_logging ? var.success_feedback_sample_rate : null

  sqs_success_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  sqs_failure_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  sqs_success_feedback_sample_rate = var.enable_delivery_logging ? var.success_feedback_sample_rate : null

  firehose_success_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  firehose_failure_feedback_role_arn    = var.enable_delivery_logging ? aws_iam_role.sns_delivery_status[0].arn : null
  firehose_success_feedback_sample_rate = var.enable_delivery_logging ? var.success_feedback_sample_rate : null

  tags = merge(
    var.tags,
    {
      Name      = "${var.name_prefix}-${each.value}"
      TopicName = each.value
    }
  )
}

################################################################################
# SNS Topic Policies
################################################################################

resource "aws_sns_topic_policy" "this" {
  for_each = local.topics_map

  arn    = aws_sns_topic.this[each.key].arn
  policy = data.aws_iam_policy_document.topic_policy[each.key].json
}

data "aws_iam_policy_document" "topic_policy" {
  for_each = local.topics_map

  # Allow account owner full access
  statement {
    sid    = "AllowAccountOwner"
    effect = "Allow"

    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"]
    }

    actions = [
      "sns:Publish",
      "sns:Subscribe",
      "sns:Receive",
      "sns:GetTopicAttributes",
      "sns:SetTopicAttributes",
      "sns:AddPermission",
      "sns:RemovePermission",
      "sns:DeleteTopic",
      "sns:ListSubscriptionsByTopic"
    ]

    resources = [aws_sns_topic.this[each.key].arn]
  }

  # Allow specified AWS services to publish
  dynamic "statement" {
    for_each = length(var.allowed_aws_services) > 0 ? [1] : []
    content {
      sid    = "AllowAWSServices"
      effect = "Allow"

      principals {
        type        = "Service"
        identifiers = var.allowed_aws_services
      }

      actions   = ["sns:Publish"]
      resources = [aws_sns_topic.this[each.key].arn]

      condition {
        test     = "StringEquals"
        variable = "aws:SourceAccount"
        values   = [data.aws_caller_identity.current.account_id]
      }
    }
  }

  # Allow specified IAM principals to publish
  dynamic "statement" {
    for_each = length(var.allowed_publish_principals) > 0 ? [1] : []
    content {
      sid    = "AllowPublishPrincipals"
      effect = "Allow"

      principals {
        type        = "AWS"
        identifiers = var.allowed_publish_principals
      }

      actions   = ["sns:Publish"]
      resources = [aws_sns_topic.this[each.key].arn]
    }
  }

  # Allow specified IAM principals to subscribe
  dynamic "statement" {
    for_each = length(var.allowed_subscribe_principals) > 0 ? [1] : []
    content {
      sid    = "AllowSubscribePrincipals"
      effect = "Allow"

      principals {
        type        = "AWS"
        identifiers = var.allowed_subscribe_principals
      }

      actions = [
        "sns:Subscribe",
        "sns:Receive"
      ]
      resources = [aws_sns_topic.this[each.key].arn]
    }
  }

  # Deny insecure transport
  statement {
    sid    = "DenyInsecureTransport"
    effect = "Deny"

    principals {
      type        = "*"
      identifiers = ["*"]
    }

    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.this[each.key].arn]

    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

################################################################################
# IAM Role for Delivery Status Logging
################################################################################

resource "aws_iam_role" "sns_delivery_status" {
  count = var.enable_delivery_logging ? 1 : 0

  name = "${var.name_prefix}-sns-delivery-status-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "sns.amazonaws.com"
        }
      }
    ]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "sns_delivery_status" {
  count = var.enable_delivery_logging ? 1 : 0

  name = "${var.name_prefix}-sns-delivery-status-policy"
  role = aws_iam_role.sns_delivery_status[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents",
          "logs:PutMetricFilter",
          "logs:PutRetentionPolicy"
        ]
        Resource = "arn:aws:logs:*:${data.aws_caller_identity.current.account_id}:log-group:sns/${var.name_prefix}/*"
      }
    ]
  })
}

################################################################################
# CloudWatch Log Groups for Delivery Status
################################################################################

resource "aws_cloudwatch_log_group" "sns_delivery_status" {
  for_each = var.enable_delivery_logging ? local.topics_map : {}

  name              = "sns/${var.name_prefix}/${each.value}/delivery-status"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn

  tags = merge(
    var.tags,
    {
      Name      = "${var.name_prefix}-${each.value}-delivery-logs"
      TopicName = each.value
    }
  )
}

################################################################################
# Data Sources
################################################################################

data "aws_caller_identity" "current" {}

data "aws_region" "current" {}
