# ===========================================
# RideFlow CloudTrail Module - AWS API Audit Logging
# ===========================================
# Comprehensive audit logging for all AWS API calls
# with multi-region support, encryption, and CloudWatch integration

# ---------------------------------------------
# Data Sources
# ---------------------------------------------

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}
data "aws_partition" "current" {}

# ---------------------------------------------
# KMS Key for CloudTrail Encryption
# ---------------------------------------------

resource "aws_kms_key" "cloudtrail" {
  description             = "KMS key for CloudTrail log encryption - ${var.prefix}"
  deletion_window_in_days = var.kms_key_deletion_window
  enable_key_rotation     = true
  multi_region            = var.enable_multi_region_kms

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "cloudtrail-key-policy"
    Statement = [
      {
        Sid    = "EnableIAMUserPermissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:${data.aws_partition.current.partition}:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "AllowCloudTrailToEncryptLogs"
        Effect = "Allow"
        Principal = {
          Service = "cloudtrail.amazonaws.com"
        }
        Action = [
          "kms:GenerateDataKey*",
          "kms:DescribeKey"
        ]
        Resource = "*"
        Condition = {
          StringLike = {
            "kms:EncryptionContext:aws:cloudtrail:arn" = "arn:${data.aws_partition.current.partition}:cloudtrail:*:${data.aws_caller_identity.current.account_id}:trail/*"
          }
        }
      },
      {
        Sid    = "AllowCloudTrailToDescribeKey"
        Effect = "Allow"
        Principal = {
          Service = "cloudtrail.amazonaws.com"
        }
        Action   = "kms:DescribeKey"
        Resource = "*"
      },
      {
        Sid    = "AllowCloudWatchLogsToUseKey"
        Effect = "Allow"
        Principal = {
          Service = "logs.${data.aws_region.current.name}.amazonaws.com"
        }
        Action = [
          "kms:Encrypt*",
          "kms:Decrypt*",
          "kms:ReEncrypt*",
          "kms:GenerateDataKey*",
          "kms:Describe*"
        ]
        Resource = "*"
        Condition = {
          ArnLike = {
            "kms:EncryptionContext:aws:logs:arn" = "arn:${data.aws_partition.current.partition}:logs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:log-group:*"
          }
        }
      },
      {
        Sid    = "AllowPrincipalsToDecryptLogs"
        Effect = "Allow"
        Principal = {
          AWS = var.log_reader_arns
        }
        Action = [
          "kms:Decrypt",
          "kms:ReEncryptFrom"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "kms:CallerAccount" = data.aws_caller_identity.current.account_id
          }
          StringLike = {
            "kms:EncryptionContext:aws:cloudtrail:arn" = "arn:${data.aws_partition.current.partition}:cloudtrail:*:${data.aws_caller_identity.current.account_id}:trail/*"
          }
        }
      }
    ]
  })

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudtrail-kms-key"
    Purpose = "CloudTrail encryption"
  })
}

resource "aws_kms_alias" "cloudtrail" {
  name          = "alias/${var.prefix}-cloudtrail"
  target_key_id = aws_kms_key.cloudtrail.key_id
}

# ---------------------------------------------
# S3 Bucket for CloudTrail Logs
# ---------------------------------------------

resource "aws_s3_bucket" "cloudtrail" {
  bucket        = "${var.prefix}-cloudtrail-logs-${data.aws_caller_identity.current.account_id}"
  force_destroy = var.force_destroy_bucket

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudtrail-logs"
    Purpose = "CloudTrail audit logs storage"
  })
}

# Block all public access
resource "aws_s3_bucket_public_access_block" "cloudtrail" {
  bucket = aws_s3_bucket.cloudtrail.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Enable versioning
resource "aws_s3_bucket_versioning" "cloudtrail" {
  bucket = aws_s3_bucket.cloudtrail.id
  versioning_configuration {
    status = "Enabled"
  }
}

# Server-side encryption with KMS
resource "aws_s3_bucket_server_side_encryption_configuration" "cloudtrail" {
  bucket = aws_s3_bucket.cloudtrail.id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = aws_kms_key.cloudtrail.arn
      sse_algorithm     = "aws:kms"
    }
    bucket_key_enabled = true
  }
}

# Lifecycle policy for log retention
resource "aws_s3_bucket_lifecycle_configuration" "cloudtrail" {
  bucket = aws_s3_bucket.cloudtrail.id

  rule {
    id     = "cloudtrail-logs-lifecycle"
    status = "Enabled"

    filter {
      prefix = "AWSLogs/"
    }

    # Transition to Intelligent-Tiering after 30 days
    transition {
      days          = 30
      storage_class = "INTELLIGENT_TIERING"
    }

    # Transition to Glacier after 90 days
    transition {
      days          = 90
      storage_class = "GLACIER"
    }

    # Transition to Glacier Deep Archive after 365 days
    transition {
      days          = 365
      storage_class = "DEEP_ARCHIVE"
    }

    # Delete after retention period
    expiration {
      days = var.log_retention_days
    }

    # Clean up incomplete multipart uploads
    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }

    # Delete noncurrent versions after specified days
    noncurrent_version_expiration {
      noncurrent_days = var.noncurrent_version_retention_days
    }

    noncurrent_version_transition {
      noncurrent_days = 30
      storage_class   = "GLACIER"
    }
  }

  depends_on = [aws_s3_bucket_versioning.cloudtrail]
}

# S3 bucket policy for CloudTrail
resource "aws_s3_bucket_policy" "cloudtrail" {
  bucket = aws_s3_bucket.cloudtrail.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AWSCloudTrailAclCheck"
        Effect = "Allow"
        Principal = {
          Service = "cloudtrail.amazonaws.com"
        }
        Action   = "s3:GetBucketAcl"
        Resource = aws_s3_bucket.cloudtrail.arn
        Condition = {
          StringEquals = {
            "aws:SourceArn" = "arn:${data.aws_partition.current.partition}:cloudtrail:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:trail/${var.prefix}-trail"
          }
        }
      },
      {
        Sid    = "AWSCloudTrailWrite"
        Effect = "Allow"
        Principal = {
          Service = "cloudtrail.amazonaws.com"
        }
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.cloudtrail.arn}/AWSLogs/${data.aws_caller_identity.current.account_id}/*"
        Condition = {
          StringEquals = {
            "s3:x-amz-acl"  = "bucket-owner-full-control"
            "aws:SourceArn" = "arn:${data.aws_partition.current.partition}:cloudtrail:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:trail/${var.prefix}-trail"
          }
        }
      },
      {
        Sid    = "AWSCloudTrailOrgWrite"
        Effect = "Allow"
        Principal = {
          Service = "cloudtrail.amazonaws.com"
        }
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.cloudtrail.arn}/AWSLogs/${var.organization_id}/*"
        Condition = {
          StringEquals = {
            "s3:x-amz-acl"  = "bucket-owner-full-control"
            "aws:SourceArn" = "arn:${data.aws_partition.current.partition}:cloudtrail:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:trail/${var.prefix}-trail"
          }
        }
      },
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.cloudtrail.arn,
          "${aws_s3_bucket.cloudtrail.arn}/*"
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      },
      {
        Sid       = "DenyIncorrectEncryptionHeader"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.cloudtrail.arn}/*"
        Condition = {
          StringNotEquals = {
            "s3:x-amz-server-side-encryption" = "aws:kms"
          }
        }
      },
      {
        Sid       = "DenyUnencryptedObjectUploads"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.cloudtrail.arn}/*"
        Condition = {
          Null = {
            "s3:x-amz-server-side-encryption" = "true"
          }
        }
      }
    ]
  })

  depends_on = [aws_s3_bucket_public_access_block.cloudtrail]
}

# ---------------------------------------------
# S3 Bucket for Access Logging (Optional)
# ---------------------------------------------

resource "aws_s3_bucket" "access_logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket        = "${var.prefix}-cloudtrail-access-logs-${data.aws_caller_identity.current.account_id}"
  force_destroy = var.force_destroy_bucket

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudtrail-access-logs"
    Purpose = "S3 access logs for CloudTrail bucket"
  })
}

resource "aws_s3_bucket_public_access_block" "access_logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.access_logs[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "access_logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.access_logs[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "access_logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.access_logs[0].id

  rule {
    id     = "access-logs-cleanup"
    status = "Enabled"

    filter {
      prefix = ""
    }

    expiration {
      days = 90
    }
  }
}

resource "aws_s3_bucket_policy" "access_logs" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.access_logs[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "S3ServerAccessLogsPolicy"
        Effect = "Allow"
        Principal = {
          Service = "logging.s3.amazonaws.com"
        }
        Action   = "s3:PutObject"
        Resource = "${aws_s3_bucket.access_logs[0].arn}/*"
        Condition = {
          ArnLike = {
            "aws:SourceArn" = aws_s3_bucket.cloudtrail.arn
          }
          StringEquals = {
            "aws:SourceAccount" = data.aws_caller_identity.current.account_id
          }
        }
      },
      {
        Sid       = "DenyInsecureTransport"
        Effect    = "Deny"
        Principal = "*"
        Action    = "s3:*"
        Resource = [
          aws_s3_bucket.access_logs[0].arn,
          "${aws_s3_bucket.access_logs[0].arn}/*"
        ]
        Condition = {
          Bool = {
            "aws:SecureTransport" = "false"
          }
        }
      }
    ]
  })
}

resource "aws_s3_bucket_logging" "cloudtrail" {
  count = var.enable_access_logging ? 1 : 0

  bucket = aws_s3_bucket.cloudtrail.id

  target_bucket = aws_s3_bucket.access_logs[0].id
  target_prefix = "cloudtrail-bucket-logs/"
}

# ---------------------------------------------
# CloudWatch Log Group for CloudTrail
# ---------------------------------------------

resource "aws_cloudwatch_log_group" "cloudtrail" {
  name              = "/aws/cloudtrail/${var.prefix}"
  retention_in_days = var.cloudwatch_log_retention_days
  kms_key_id        = aws_kms_key.cloudtrail.arn

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudtrail-logs"
    Purpose = "CloudTrail CloudWatch integration"
  })
}

# ---------------------------------------------
# IAM Role for CloudTrail CloudWatch Integration
# ---------------------------------------------

resource "aws_iam_role" "cloudtrail_cloudwatch" {
  name = "${var.prefix}-cloudtrail-cloudwatch-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "cloudtrail.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudtrail-cloudwatch-role"
    Purpose = "CloudTrail to CloudWatch Logs delivery"
  })
}

resource "aws_iam_role_policy" "cloudtrail_cloudwatch" {
  name = "${var.prefix}-cloudtrail-cloudwatch-policy"
  role = aws_iam_role.cloudtrail_cloudwatch.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AWSCloudTrailCreateLogStream"
        Effect = "Allow"
        Action = [
          "logs:CreateLogStream"
        ]
        Resource = "${aws_cloudwatch_log_group.cloudtrail.arn}:*"
      },
      {
        Sid    = "AWSCloudTrailPutLogEvents"
        Effect = "Allow"
        Action = [
          "logs:PutLogEvents"
        ]
        Resource = "${aws_cloudwatch_log_group.cloudtrail.arn}:*"
      }
    ]
  })
}

# ---------------------------------------------
# CloudTrail Trail
# ---------------------------------------------

resource "aws_cloudtrail" "main" {
  name                          = "${var.prefix}-trail"
  s3_bucket_name                = aws_s3_bucket.cloudtrail.id
  s3_key_prefix                 = var.s3_key_prefix
  include_global_service_events = true
  is_multi_region_trail         = var.is_multi_region_trail
  enable_log_file_validation    = true
  kms_key_id                    = aws_kms_key.cloudtrail.arn
  enable_logging                = var.enable_logging
  is_organization_trail         = var.is_organization_trail

  cloud_watch_logs_group_arn = "${aws_cloudwatch_log_group.cloudtrail.arn}:*"
  cloud_watch_logs_role_arn  = aws_iam_role.cloudtrail_cloudwatch.arn

  # Management events configuration
  dynamic "event_selector" {
    for_each = var.enable_management_events ? [1] : []
    content {
      read_write_type           = var.management_events_read_write_type
      include_management_events = true

      # Exclude KMS and RDS Data API events to reduce noise (optional)
      dynamic "exclude_management_event_source" {
        for_each = var.exclude_management_event_sources
        content {
          event_source = exclude_management_event_source.value
        }
      }
    }
  }

  # S3 data events (optional)
  dynamic "event_selector" {
    for_each = var.enable_s3_data_events ? [1] : []
    content {
      read_write_type           = var.s3_data_events_read_write_type
      include_management_events = false

      data_resource {
        type   = "AWS::S3::Object"
        values = var.s3_data_event_buckets
      }
    }
  }

  # Lambda data events (optional)
  dynamic "event_selector" {
    for_each = var.enable_lambda_data_events ? [1] : []
    content {
      read_write_type           = var.lambda_data_events_read_write_type
      include_management_events = false

      data_resource {
        type   = "AWS::Lambda::Function"
        values = var.lambda_data_event_functions
      }
    }
  }

  # Advanced event selectors for fine-grained control (optional)
  dynamic "advanced_event_selector" {
    for_each = var.advanced_event_selectors
    content {
      name = advanced_event_selector.value.name

      dynamic "field_selector" {
        for_each = advanced_event_selector.value.field_selectors
        content {
          field           = field_selector.value.field
          equals          = lookup(field_selector.value, "equals", null)
          not_equals      = lookup(field_selector.value, "not_equals", null)
          starts_with     = lookup(field_selector.value, "starts_with", null)
          not_starts_with = lookup(field_selector.value, "not_starts_with", null)
          ends_with       = lookup(field_selector.value, "ends_with", null)
          not_ends_with   = lookup(field_selector.value, "not_ends_with", null)
        }
      }
    }
  }

  # Insight selectors for anomaly detection
  dynamic "insight_selector" {
    for_each = var.enable_insights ? var.insight_types : []
    content {
      insight_type = insight_selector.value
    }
  }

  tags = merge(var.tags, {
    Name    = "${var.prefix}-cloudtrail"
    Purpose = "AWS API audit logging"
  })

  depends_on = [
    aws_s3_bucket_policy.cloudtrail,
    aws_iam_role_policy.cloudtrail_cloudwatch
  ]
}

# ---------------------------------------------
# CloudWatch Metric Filters and Alarms
# ---------------------------------------------

# Metric filter for unauthorized API calls
resource "aws_cloudwatch_log_metric_filter" "unauthorized_api_calls" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-unauthorized-api-calls"
  pattern        = "{ ($.errorCode = \"*UnauthorizedAccess*\") || ($.errorCode = \"AccessDenied*\") }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "UnauthorizedAPICalls"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "unauthorized_api_calls" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-unauthorized-api-calls"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "UnauthorizedAPICalls"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = var.unauthorized_api_calls_threshold
  alarm_description   = "Alarm when unauthorized API calls exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-unauthorized-api-calls-alarm"
  })
}

# Metric filter for root account usage
resource "aws_cloudwatch_log_metric_filter" "root_account_usage" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-root-account-usage"
  pattern        = "{ $.userIdentity.type = \"Root\" && $.userIdentity.invokedBy NOT EXISTS && $.eventType != \"AwsServiceEvent\" }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "RootAccountUsage"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "root_account_usage" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-root-account-usage"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "RootAccountUsage"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alarm when root account is used"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-root-account-usage-alarm"
  })
}

# Metric filter for IAM policy changes
resource "aws_cloudwatch_log_metric_filter" "iam_policy_changes" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-iam-policy-changes"
  pattern        = "{ ($.eventName=DeleteGroupPolicy) || ($.eventName=DeleteRolePolicy) || ($.eventName=DeleteUserPolicy) || ($.eventName=PutGroupPolicy) || ($.eventName=PutRolePolicy) || ($.eventName=PutUserPolicy) || ($.eventName=CreatePolicy) || ($.eventName=DeletePolicy) || ($.eventName=CreatePolicyVersion) || ($.eventName=DeletePolicyVersion) || ($.eventName=AttachRolePolicy) || ($.eventName=DetachRolePolicy) || ($.eventName=AttachUserPolicy) || ($.eventName=DetachUserPolicy) || ($.eventName=AttachGroupPolicy) || ($.eventName=DetachGroupPolicy) }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "IAMPolicyChanges"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "iam_policy_changes" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-iam-policy-changes"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "IAMPolicyChanges"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = var.iam_changes_threshold
  alarm_description   = "Alarm when IAM policy changes exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-iam-policy-changes-alarm"
  })
}

# Metric filter for CloudTrail configuration changes
resource "aws_cloudwatch_log_metric_filter" "cloudtrail_config_changes" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-cloudtrail-config-changes"
  pattern        = "{ ($.eventName = CreateTrail) || ($.eventName = UpdateTrail) || ($.eventName = DeleteTrail) || ($.eventName = StartLogging) || ($.eventName = StopLogging) }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "CloudTrailConfigChanges"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "cloudtrail_config_changes" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-cloudtrail-config-changes"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "CloudTrailConfigChanges"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alarm when CloudTrail configuration is changed"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-cloudtrail-config-changes-alarm"
  })
}

# Metric filter for console login without MFA
resource "aws_cloudwatch_log_metric_filter" "console_login_without_mfa" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-console-login-without-mfa"
  pattern        = "{ ($.eventName = \"ConsoleLogin\") && ($.additionalEventData.MFAUsed != \"Yes\") }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "ConsoleLoginWithoutMFA"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "console_login_without_mfa" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-console-login-without-mfa"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "ConsoleLoginWithoutMFA"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alarm when console login occurs without MFA"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-console-login-without-mfa-alarm"
  })
}

# Metric filter for security group changes
resource "aws_cloudwatch_log_metric_filter" "security_group_changes" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-security-group-changes"
  pattern        = "{ ($.eventName = AuthorizeSecurityGroupIngress) || ($.eventName = AuthorizeSecurityGroupEgress) || ($.eventName = RevokeSecurityGroupIngress) || ($.eventName = RevokeSecurityGroupEgress) || ($.eventName = CreateSecurityGroup) || ($.eventName = DeleteSecurityGroup) }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "SecurityGroupChanges"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "security_group_changes" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-security-group-changes"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "SecurityGroupChanges"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = var.security_group_changes_threshold
  alarm_description   = "Alarm when security group changes exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-security-group-changes-alarm"
  })
}

# Metric filter for NACL changes
resource "aws_cloudwatch_log_metric_filter" "nacl_changes" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-nacl-changes"
  pattern        = "{ ($.eventName = CreateNetworkAcl) || ($.eventName = CreateNetworkAclEntry) || ($.eventName = DeleteNetworkAcl) || ($.eventName = DeleteNetworkAclEntry) || ($.eventName = ReplaceNetworkAclEntry) || ($.eventName = ReplaceNetworkAclAssociation) }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "NACLChanges"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "nacl_changes" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-nacl-changes"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "NACLChanges"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = var.nacl_changes_threshold
  alarm_description   = "Alarm when NACL changes exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-nacl-changes-alarm"
  })
}

# Metric filter for VPC changes
resource "aws_cloudwatch_log_metric_filter" "vpc_changes" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-vpc-changes"
  pattern        = "{ ($.eventName = CreateVpc) || ($.eventName = DeleteVpc) || ($.eventName = ModifyVpcAttribute) || ($.eventName = AcceptVpcPeeringConnection) || ($.eventName = CreateVpcPeeringConnection) || ($.eventName = DeleteVpcPeeringConnection) || ($.eventName = RejectVpcPeeringConnection) || ($.eventName = AttachClassicLinkVpc) || ($.eventName = DetachClassicLinkVpc) || ($.eventName = DisableVpcClassicLink) || ($.eventName = EnableVpcClassicLink) }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "VPCChanges"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "vpc_changes" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-vpc-changes"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "VPCChanges"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = var.vpc_changes_threshold
  alarm_description   = "Alarm when VPC changes exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-vpc-changes-alarm"
  })
}

# Metric filter for KMS key deletion or disable
resource "aws_cloudwatch_log_metric_filter" "kms_key_changes" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-kms-key-changes"
  pattern        = "{ ($.eventSource = kms.amazonaws.com) && (($.eventName=DisableKey) || ($.eventName=ScheduleKeyDeletion)) }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "KMSKeyChanges"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "kms_key_changes" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-kms-key-changes"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "KMSKeyChanges"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alarm when KMS key is disabled or scheduled for deletion"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-kms-key-changes-alarm"
  })
}

# Metric filter for S3 bucket policy changes
resource "aws_cloudwatch_log_metric_filter" "s3_bucket_policy_changes" {
  count = var.enable_security_alerts ? 1 : 0

  name           = "${var.prefix}-s3-bucket-policy-changes"
  pattern        = "{ ($.eventSource = s3.amazonaws.com) && (($.eventName = PutBucketAcl) || ($.eventName = PutBucketPolicy) || ($.eventName = PutBucketCors) || ($.eventName = PutBucketLifecycle) || ($.eventName = PutBucketReplication) || ($.eventName = DeleteBucketPolicy) || ($.eventName = DeleteBucketCors) || ($.eventName = DeleteBucketLifecycle) || ($.eventName = DeleteBucketReplication)) }"
  log_group_name = aws_cloudwatch_log_group.cloudtrail.name

  metric_transformation {
    name          = "S3BucketPolicyChanges"
    namespace     = "${var.prefix}/CloudTrailMetrics"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_metric_alarm" "s3_bucket_policy_changes" {
  count = var.enable_security_alerts ? 1 : 0

  alarm_name          = "${var.prefix}-s3-bucket-policy-changes"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "S3BucketPolicyChanges"
  namespace           = "${var.prefix}/CloudTrailMetrics"
  period              = 300
  statistic           = "Sum"
  threshold           = var.s3_policy_changes_threshold
  alarm_description   = "Alarm when S3 bucket policy changes exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  tags = merge(var.tags, {
    Name = "${var.prefix}-s3-bucket-policy-changes-alarm"
  })
}
