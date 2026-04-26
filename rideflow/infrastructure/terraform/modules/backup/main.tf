# ===========================================
# RideFlow Backup Module (AWS Backup)
# ===========================================
# SRE-001 & SRE-002 ENHANCEMENTS:
# - Cross-region backup vault for DR
# - Enhanced backup plans with compliance
# - Backup restore SLA metrics support
# ===========================================

# ---------------------------------------------
# Primary Region Backup Vault
# ---------------------------------------------
resource "aws_backup_vault" "main" {
  name        = "${var.resource_prefix}-backup-vault"
  kms_key_arn = var.kms_key_arn

  tags = merge(var.tags, {
    Purpose = "Primary backup vault"
    Region  = var.primary_region
  })
}

# ---------------------------------------------
# Cross-Region DR Backup Vault
# ---------------------------------------------
resource "aws_backup_vault" "dr" {
  provider    = aws.dr
  name        = "${var.resource_prefix}-dr-backup-vault"
  kms_key_arn = var.dr_kms_key_arn

  tags = merge(var.tags, {
    Purpose = "Disaster Recovery backup vault"
    Region  = var.dr_region
  })
}

# ---------------------------------------------
# Backup Vault Lock (Compliance)
# ---------------------------------------------
resource "aws_backup_vault_lock_configuration" "main" {
  count             = var.enable_vault_lock ? 1 : 0
  backup_vault_name = aws_backup_vault.main.name
  min_retention_days = var.min_retention_days
  max_retention_days = var.max_retention_days
}

resource "aws_backup_vault_lock_configuration" "dr" {
  count             = var.enable_vault_lock ? 1 : 0
  provider          = aws.dr
  backup_vault_name = aws_backup_vault.dr.name
  min_retention_days = var.min_retention_days
  max_retention_days = var.max_retention_days
}

# ---------------------------------------------
# Enhanced Backup Plan with Cross-Region Copy
# ---------------------------------------------
resource "aws_backup_plan" "main" {
  name = "${var.resource_prefix}-backup-plan"

  # Daily backup rule with cross-region copy
  rule {
    rule_name         = "daily-backup"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 2 * * ? *)"
    start_window      = 60   # 1 hour start window
    completion_window = 180  # 3 hour completion window

    lifecycle {
      delete_after = var.backup_retention_days
    }

    # Cross-region copy for DR
    copy_action {
      destination_vault_arn = aws_backup_vault.dr.arn
      lifecycle {
        delete_after = var.dr_backup_retention_days
      }
    }

    recovery_point_tags = {
      BackupType  = "Daily"
      Environment = var.environment
      Compliance  = "Required"
    }
  }

  # Hourly backup for critical databases
  rule {
    rule_name         = "hourly-critical-backup"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 * * * ? *)"
    start_window      = 60
    completion_window = 120

    lifecycle {
      delete_after = var.hourly_backup_retention_days
    }

    recovery_point_tags = {
      BackupType  = "Hourly"
      Environment = var.environment
      Priority    = "Critical"
    }
  }

  # Weekly backup with longer retention
  rule {
    rule_name         = "weekly-backup"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 3 ? * SUN *)"
    start_window      = 120
    completion_window = 360

    lifecycle {
      cold_storage_after = var.cold_storage_after_days
      delete_after       = var.weekly_backup_retention_days
    }

    # Cross-region copy for weekly backups
    copy_action {
      destination_vault_arn = aws_backup_vault.dr.arn
      lifecycle {
        cold_storage_after = var.cold_storage_after_days
        delete_after       = var.weekly_backup_retention_days * 2
      }
    }

    recovery_point_tags = {
      BackupType  = "Weekly"
      Environment = var.environment
      Compliance  = "Archive"
    }
  }

  # Monthly backup for compliance
  rule {
    rule_name         = "monthly-backup"
    target_vault_name = aws_backup_vault.main.name
    schedule          = "cron(0 4 1 * ? *)"
    start_window      = 120
    completion_window = 480

    lifecycle {
      cold_storage_after = 30
      delete_after       = var.monthly_backup_retention_days
    }

    copy_action {
      destination_vault_arn = aws_backup_vault.dr.arn
      lifecycle {
        cold_storage_after = 30
        delete_after       = var.monthly_backup_retention_days
      }
    }

    recovery_point_tags = {
      BackupType  = "Monthly"
      Environment = var.environment
      Compliance  = "Long-term"
    }
  }

  advanced_backup_setting {
    backup_options = {
      WindowsVSS = "disabled"
    }
    resource_type = "EC2"
  }

  tags = var.tags
}

# ---------------------------------------------
# IAM Role for Backup Operations
# ---------------------------------------------
resource "aws_iam_role" "backup" {
  name = "${var.resource_prefix}-backup-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "backup.amazonaws.com" }
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy_attachment" "backup" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForBackup"
}

resource "aws_iam_role_policy_attachment" "restore" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForRestores"
}

# Cross-region copy permissions
resource "aws_iam_role_policy" "cross_region_copy" {
  name = "${var.resource_prefix}-cross-region-copy-policy"
  role = aws_iam_role.backup.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "backup:CopyIntoBackupVault",
          "backup:DescribeBackupVault"
        ]
        Resource = aws_backup_vault.dr.arn
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey"
        ]
        Resource = [
          var.kms_key_arn,
          var.dr_kms_key_arn
        ]
      }
    ]
  })
}

# ---------------------------------------------
# Backup Selections
# ---------------------------------------------
resource "aws_backup_selection" "rds" {
  count        = var.rds_arn != "" ? 1 : 0
  iam_role_arn = aws_iam_role.backup.arn
  name         = "${var.resource_prefix}-rds-backup"
  plan_id      = aws_backup_plan.main.id

  resources = [var.rds_arn]

  condition {
    string_equals {
      key   = "aws:ResourceTag/BackupEnabled"
      value = "true"
    }
  }
}

resource "aws_backup_selection" "documentdb" {
  count        = var.documentdb_arn != "" ? 1 : 0
  iam_role_arn = aws_iam_role.backup.arn
  name         = "${var.resource_prefix}-documentdb-backup"
  plan_id      = aws_backup_plan.main.id

  resources = [var.documentdb_arn]
}

# Tag-based backup selection for all tagged resources
resource "aws_backup_selection" "tagged_resources" {
  iam_role_arn = aws_iam_role.backup.arn
  name         = "${var.resource_prefix}-tagged-resources-backup"
  plan_id      = aws_backup_plan.main.id

  selection_tag {
    type  = "STRINGEQUALS"
    key   = "BackupEnabled"
    value = "true"
  }
}

# ---------------------------------------------
# Backup Vault Notifications (SNS)
# ---------------------------------------------
resource "aws_sns_topic" "backup_notifications" {
  name = "${var.resource_prefix}-backup-notifications"
  tags = var.tags
}

resource "aws_backup_vault_notifications" "main" {
  backup_vault_name   = aws_backup_vault.main.name
  sns_topic_arn       = aws_sns_topic.backup_notifications.arn
  backup_vault_events = [
    "BACKUP_JOB_STARTED",
    "BACKUP_JOB_COMPLETED",
    "BACKUP_JOB_FAILED",
    "RESTORE_JOB_STARTED",
    "RESTORE_JOB_COMPLETED",
    "RESTORE_JOB_FAILED",
    "COPY_JOB_STARTED",
    "COPY_JOB_SUCCESSFUL",
    "COPY_JOB_FAILED"
  ]
}

resource "aws_backup_vault_notifications" "dr" {
  provider            = aws.dr
  backup_vault_name   = aws_backup_vault.dr.name
  sns_topic_arn       = aws_sns_topic.backup_notifications.arn
  backup_vault_events = [
    "BACKUP_JOB_COMPLETED",
    "BACKUP_JOB_FAILED",
    "RESTORE_JOB_COMPLETED",
    "RESTORE_JOB_FAILED",
    "COPY_JOB_SUCCESSFUL",
    "COPY_JOB_FAILED"
  ]
}

# ---------------------------------------------
# Backup Report Plan (SLA Metrics)
# ---------------------------------------------
resource "aws_backup_report_plan" "backup_jobs" {
  name        = "${var.resource_prefix}-backup-jobs-report"
  description = "Report on backup job status and SLA compliance"

  report_delivery_channel {
    formats        = ["CSV", "JSON"]
    s3_bucket_name = var.reports_bucket_name
    s3_key_prefix  = "backup-reports/jobs"
  }

  report_setting {
    report_template = "BACKUP_JOB_REPORT"
    accounts        = [data.aws_caller_identity.current.account_id]
    regions         = [var.primary_region, var.dr_region]
  }

  tags = var.tags
}

resource "aws_backup_report_plan" "restore_jobs" {
  name        = "${var.resource_prefix}-restore-jobs-report"
  description = "Report on restore job status for RTO validation"

  report_delivery_channel {
    formats        = ["CSV", "JSON"]
    s3_bucket_name = var.reports_bucket_name
    s3_key_prefix  = "backup-reports/restores"
  }

  report_setting {
    report_template = "RESTORE_JOB_REPORT"
    accounts        = [data.aws_caller_identity.current.account_id]
    regions         = [var.primary_region, var.dr_region]
  }

  tags = var.tags
}

resource "aws_backup_report_plan" "copy_jobs" {
  name        = "${var.resource_prefix}-copy-jobs-report"
  description = "Report on cross-region copy jobs"

  report_delivery_channel {
    formats        = ["CSV", "JSON"]
    s3_bucket_name = var.reports_bucket_name
    s3_key_prefix  = "backup-reports/copies"
  }

  report_setting {
    report_template = "COPY_JOB_REPORT"
    accounts        = [data.aws_caller_identity.current.account_id]
    regions         = [var.primary_region, var.dr_region]
  }

  tags = var.tags
}

# ---------------------------------------------
# CloudWatch Alarms for Backup SLA
# ---------------------------------------------
resource "aws_cloudwatch_metric_alarm" "backup_job_failed" {
  alarm_name          = "${var.resource_prefix}-backup-job-failed"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "NumberOfBackupJobsFailed"
  namespace           = "AWS/Backup"
  period              = 86400  # 24 hours
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Backup job failed in the last 24 hours"
  alarm_actions       = [aws_sns_topic.backup_notifications.arn]
  ok_actions          = [aws_sns_topic.backup_notifications.arn]

  dimensions = {
    BackupVaultName = aws_backup_vault.main.name
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "copy_job_failed" {
  alarm_name          = "${var.resource_prefix}-copy-job-failed"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "NumberOfCopyJobsFailed"
  namespace           = "AWS/Backup"
  period              = 86400
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Cross-region copy job failed"
  alarm_actions       = [aws_sns_topic.backup_notifications.arn]

  dimensions = {
    BackupVaultName = aws_backup_vault.main.name
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "backup_rpo_breach" {
  alarm_name          = "${var.resource_prefix}-backup-rpo-breach"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 1
  metric_name         = "NumberOfBackupJobsCompleted"
  namespace           = "AWS/Backup"
  period              = 3600  # 1 hour
  statistic           = "Sum"
  threshold           = 1
  alarm_description   = "No backup completed in the last hour - potential RPO breach"
  alarm_actions       = [aws_sns_topic.backup_notifications.arn]

  dimensions = {
    BackupVaultName = aws_backup_vault.main.name
  }

  tags = var.tags
}

# ---------------------------------------------
# Data Sources
# ---------------------------------------------
data "aws_caller_identity" "current" {}
