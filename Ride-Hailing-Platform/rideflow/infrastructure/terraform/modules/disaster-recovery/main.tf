# =============================================================================
# RideFlow Disaster Recovery Module
# =============================================================================
# Provides cross-region DR capabilities for the RideFlow platform on AWS:
# - AWS Backup vault with KMS encryption and tiered retention
# - S3 cross-region replication for critical buckets
# - RDS cross-region read replica (production only)
# - DynamoDB global table for Terraform state locking
# - SNS notifications for backup events
# - EBS volume backup for Prometheus/Grafana persistent volumes
# =============================================================================

terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
      configuration_aliases = [aws.dr]
    }
  }
}

# -----------------------------------------------------------------------------
# Data Sources
# -----------------------------------------------------------------------------

data "aws_caller_identity" "current" {}
data "aws_region" "primary" {}
data "aws_region" "dr" {
  provider = aws.dr
}

# -----------------------------------------------------------------------------
# KMS Keys for Encryption
# -----------------------------------------------------------------------------

resource "aws_kms_key" "backup_primary" {
  description             = "KMS key for RideFlow backup vault encryption (primary)"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EnableRootAccountAccess"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "AllowBackupServiceAccess"
        Effect = "Allow"
        Principal = {
          Service = "backup.amazonaws.com"
        }
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey",
          "kms:DescribeKey",
          "kms:CreateGrant",
          "kms:ListGrants",
          "kms:RevokeGrant"
        ]
        Resource = "*"
      }
    ]
  })

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-backup-kms-primary"
    Purpose = "Backup encryption (primary region)"
  })
}

resource "aws_kms_alias" "backup_primary" {
  name          = "alias/${var.resource_prefix}-backup-primary"
  target_key_id = aws_kms_key.backup_primary.key_id
}

resource "aws_kms_key" "backup_dr" {
  provider                = aws.dr
  description             = "KMS key for RideFlow backup vault encryption (DR)"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EnableRootAccountAccess"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "AllowBackupServiceAccess"
        Effect = "Allow"
        Principal = {
          Service = "backup.amazonaws.com"
        }
        Action = [
          "kms:Decrypt",
          "kms:GenerateDataKey",
          "kms:DescribeKey",
          "kms:CreateGrant",
          "kms:ListGrants",
          "kms:RevokeGrant"
        ]
        Resource = "*"
      }
    ]
  })

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-backup-kms-dr"
    Purpose = "Backup encryption (DR region)"
  })
}

resource "aws_kms_alias" "backup_dr" {
  provider      = aws.dr
  name          = "alias/${var.resource_prefix}-backup-dr"
  target_key_id = aws_kms_key.backup_dr.key_id
}

# -----------------------------------------------------------------------------
# AWS Backup Vaults
# -----------------------------------------------------------------------------

resource "aws_backup_vault" "primary" {
  name        = "${var.resource_prefix}-dr-vault-primary"
  kms_key_arn = aws_kms_key.backup_primary.arn

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-dr-vault-primary"
    Purpose = "Disaster recovery backup vault (primary)"
    Region  = data.aws_region.primary.name
  })
}

resource "aws_backup_vault" "dr" {
  provider    = aws.dr
  name        = "${var.resource_prefix}-dr-vault-dr"
  kms_key_arn = aws_kms_key.backup_dr.arn

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-dr-vault-dr"
    Purpose = "Disaster recovery backup vault (DR)"
    Region  = data.aws_region.dr.name
  })
}

# Vault lock for compliance (optional, enabled per variable)
resource "aws_backup_vault_lock_configuration" "primary" {
  count               = var.enable_vault_lock ? 1 : 0
  backup_vault_name   = aws_backup_vault.primary.name
  min_retention_days  = var.vault_lock_min_retention_days
  max_retention_days  = var.vault_lock_max_retention_days
  changeable_for_days = var.vault_lock_changeable_days
}

resource "aws_backup_vault_lock_configuration" "dr" {
  count               = var.enable_vault_lock ? 1 : 0
  provider            = aws.dr
  backup_vault_name   = aws_backup_vault.dr.name
  min_retention_days  = var.vault_lock_min_retention_days
  max_retention_days  = var.vault_lock_max_retention_days
  changeable_for_days = var.vault_lock_changeable_days
}

# -----------------------------------------------------------------------------
# IAM Role for AWS Backup
# -----------------------------------------------------------------------------

resource "aws_iam_role" "backup" {
  name = "${var.resource_prefix}-dr-backup-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "backup.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-dr-backup-role"
    Purpose = "IAM role for AWS Backup DR operations"
  })
}

resource "aws_iam_role_policy_attachment" "backup_service" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForBackup"
}

resource "aws_iam_role_policy_attachment" "backup_restore" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForRestores"
}

resource "aws_iam_role_policy_attachment" "backup_s3" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/AWSBackupServiceRolePolicyForS3Backup"
}

resource "aws_iam_role_policy_attachment" "backup_s3_restore" {
  role       = aws_iam_role.backup.name
  policy_arn = "arn:aws:iam::aws:policy/AWSBackupServiceRolePolicyForS3Restore"
}

resource "aws_iam_role_policy" "backup_cross_region" {
  name = "${var.resource_prefix}-dr-cross-region-copy"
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
          "kms:GenerateDataKey",
          "kms:DescribeKey",
          "kms:CreateGrant",
          "kms:ReEncryptFrom",
          "kms:ReEncryptTo"
        ]
        Resource = [
          aws_kms_key.backup_primary.arn,
          aws_kms_key.backup_dr.arn
        ]
      }
    ]
  })
}

# -----------------------------------------------------------------------------
# RDS Backup Plan — Tiered Retention
# -----------------------------------------------------------------------------

resource "aws_backup_plan" "rds" {
  name = "${var.resource_prefix}-rds-backup-plan"

  # Hourly snapshots — keep 24
  rule {
    rule_name         = "rds-hourly"
    target_vault_name = aws_backup_vault.primary.name
    schedule          = "cron(0 * * * ? *)"
    start_window      = 60
    completion_window = 120

    lifecycle {
      delete_after = 1 # 1 day = 24 hourly snapshots retained
    }

    copy_action {
      destination_vault_arn = aws_backup_vault.dr.arn
      lifecycle {
        delete_after = 1
      }
    }

    recovery_point_tags = merge(var.tags, {
      BackupType = "Hourly"
      Service    = "RDS"
    })
  }

  # Daily snapshots — keep 30
  rule {
    rule_name         = "rds-daily"
    target_vault_name = aws_backup_vault.primary.name
    schedule          = "cron(0 2 * * ? *)"
    start_window      = 60
    completion_window = 180

    lifecycle {
      delete_after = 30
    }

    copy_action {
      destination_vault_arn = aws_backup_vault.dr.arn
      lifecycle {
        delete_after = 30
      }
    }

    recovery_point_tags = merge(var.tags, {
      BackupType = "Daily"
      Service    = "RDS"
    })
  }

  # Weekly snapshots — keep 12 weeks
  rule {
    rule_name         = "rds-weekly"
    target_vault_name = aws_backup_vault.primary.name
    schedule          = "cron(0 3 ? * SUN *)"
    start_window      = 120
    completion_window = 360

    lifecycle {
      cold_storage_after = 30
      delete_after       = 84 # 12 weeks
    }

    copy_action {
      destination_vault_arn = aws_backup_vault.dr.arn
      lifecycle {
        cold_storage_after = 30
        delete_after       = 84
      }
    }

    recovery_point_tags = merge(var.tags, {
      BackupType = "Weekly"
      Service    = "RDS"
    })
  }

  # Monthly snapshots — keep 12 months
  rule {
    rule_name         = "rds-monthly"
    target_vault_name = aws_backup_vault.primary.name
    schedule          = "cron(0 4 1 * ? *)"
    start_window      = 120
    completion_window = 480

    lifecycle {
      cold_storage_after = 30
      delete_after       = 365
    }

    copy_action {
      destination_vault_arn = aws_backup_vault.dr.arn
      lifecycle {
        cold_storage_after = 30
        delete_after       = 365
      }
    }

    recovery_point_tags = merge(var.tags, {
      BackupType = "Monthly"
      Service    = "RDS"
    })
  }

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-rds-backup-plan"
    Purpose = "RDS tiered backup with cross-region copy"
  })
}

resource "aws_backup_selection" "rds" {
  iam_role_arn = aws_iam_role.backup.arn
  name         = "${var.resource_prefix}-rds-selection"
  plan_id      = aws_backup_plan.rds.id

  resources = var.rds_cluster_arns

  condition {
    string_equals {
      key   = "aws:ResourceTag/BackupEnabled"
      value = "true"
    }
  }
}

# -----------------------------------------------------------------------------
# EBS Volume Backup Plan (Prometheus/Grafana PVs)
# -----------------------------------------------------------------------------

resource "aws_backup_plan" "ebs" {
  name = "${var.resource_prefix}-ebs-backup-plan"

  # Daily snapshots — keep 7
  rule {
    rule_name         = "ebs-daily"
    target_vault_name = aws_backup_vault.primary.name
    schedule          = "cron(0 5 * * ? *)"
    start_window      = 60
    completion_window = 120

    lifecycle {
      delete_after = 7
    }

    recovery_point_tags = merge(var.tags, {
      BackupType = "Daily"
      Service    = "EBS"
      Purpose    = "Monitoring PVs"
    })
  }

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-ebs-backup-plan"
    Purpose = "EBS volume backup for Prometheus/Grafana PVs"
  })
}

resource "aws_backup_selection" "ebs" {
  iam_role_arn = aws_iam_role.backup.arn
  name         = "${var.resource_prefix}-ebs-selection"
  plan_id      = aws_backup_plan.ebs.id

  selection_tag {
    type  = "STRINGEQUALS"
    key   = "kubernetes.io/created-for/pvc/namespace"
    value = "monitoring"
  }
}

# Tag-based fallback selection for explicitly tagged EBS volumes
resource "aws_backup_selection" "ebs_tagged" {
  iam_role_arn = aws_iam_role.backup.arn
  name         = "${var.resource_prefix}-ebs-tagged-selection"
  plan_id      = aws_backup_plan.ebs.id

  selection_tag {
    type  = "STRINGEQUALS"
    key   = "BackupEnabled"
    value = "monitoring-pv"
  }
}

# -----------------------------------------------------------------------------
# S3 Cross-Region Replication for Critical Buckets
# -----------------------------------------------------------------------------

# IAM role for S3 replication
resource "aws_iam_role" "s3_replication" {
  name = "${var.resource_prefix}-s3-replication-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "s3.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-s3-replication-role"
    Purpose = "IAM role for S3 cross-region replication"
  })
}

resource "aws_iam_role_policy" "s3_replication" {
  name = "${var.resource_prefix}-s3-replication-policy"
  role = aws_iam_role.s3_replication.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:GetReplicationConfiguration",
          "s3:ListBucket"
        ]
        Resource = [for b in var.s3_source_bucket_arns : b]
      },
      {
        Effect = "Allow"
        Action = [
          "s3:GetObjectVersionForReplication",
          "s3:GetObjectVersionAcl",
          "s3:GetObjectVersionTagging"
        ]
        Resource = [for b in var.s3_source_bucket_arns : "${b}/*"]
      },
      {
        Effect = "Allow"
        Action = [
          "s3:ReplicateObject",
          "s3:ReplicateDelete",
          "s3:ReplicateTags"
        ]
        Resource = [for b in var.s3_destination_bucket_arns : "${b}/*"]
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Decrypt"
        ]
        Resource = [aws_kms_key.backup_primary.arn]
      },
      {
        Effect = "Allow"
        Action = [
          "kms:Encrypt",
          "kms:GenerateDataKey"
        ]
        Resource = [aws_kms_key.backup_dr.arn]
      }
    ]
  })
}

# S3 replication configuration for uploads bucket
resource "aws_s3_bucket_replication_configuration" "uploads" {
  count  = var.uploads_bucket_id != "" ? 1 : 0
  bucket = var.uploads_bucket_id
  role   = aws_iam_role.s3_replication.arn

  rule {
    id     = "replicate-uploads-to-dr"
    status = "Enabled"

    filter {
      prefix = ""
    }

    destination {
      bucket        = var.uploads_destination_bucket_arn
      storage_class = "STANDARD_IA"

      encryption_configuration {
        replica_kms_key_id = aws_kms_key.backup_dr.arn
      }

      metrics {
        status = "Enabled"
        event_threshold {
          minutes = 15
        }
      }

      replication_time {
        status = "Enabled"
        time {
          minutes = 15
        }
      }
    }

    source_selection_criteria {
      sse_kms_encrypted_objects {
        status = "Enabled"
      }
    }

    delete_marker_replication {
      status = "Enabled"
    }
  }
}

# S3 replication configuration for backups bucket
resource "aws_s3_bucket_replication_configuration" "backups" {
  count  = var.backups_bucket_id != "" ? 1 : 0
  bucket = var.backups_bucket_id
  role   = aws_iam_role.s3_replication.arn

  rule {
    id     = "replicate-backups-to-dr"
    status = "Enabled"

    filter {
      prefix = ""
    }

    destination {
      bucket        = var.backups_destination_bucket_arn
      storage_class = "STANDARD_IA"

      encryption_configuration {
        replica_kms_key_id = aws_kms_key.backup_dr.arn
      }

      metrics {
        status = "Enabled"
        event_threshold {
          minutes = 15
        }
      }

      replication_time {
        status = "Enabled"
        time {
          minutes = 15
        }
      }
    }

    source_selection_criteria {
      sse_kms_encrypted_objects {
        status = "Enabled"
      }
    }

    delete_marker_replication {
      status = "Enabled"
    }
  }
}

# -----------------------------------------------------------------------------
# RDS Cross-Region Read Replica (Production Only)
# -----------------------------------------------------------------------------

resource "aws_db_instance" "dr_replica" {
  count = var.environment == "production" && var.rds_source_instance_arn != "" ? 1 : 0

  provider = aws.dr

  identifier          = "${var.resource_prefix}-dr-replica"
  replicate_source_db = var.rds_source_instance_arn
  instance_class      = var.dr_rds_instance_class

  # Storage
  storage_encrypted = true
  kms_key_id        = aws_kms_key.backup_dr.arn

  # Network
  db_subnet_group_name   = var.dr_db_subnet_group_name
  vpc_security_group_ids = var.dr_rds_security_group_ids

  # Configuration
  multi_az                     = var.dr_rds_multi_az
  auto_minor_version_upgrade   = true
  backup_retention_period      = 7
  deletion_protection          = true
  performance_insights_enabled = true
  monitoring_interval          = 60
  monitoring_role_arn          = var.dr_rds_monitoring_role_arn

  # Parameters
  parameter_group_name = var.dr_rds_parameter_group_name

  tags = merge(var.tags, {
    Name        = "${var.resource_prefix}-dr-replica"
    Purpose     = "Cross-region read replica for disaster recovery"
    Region      = data.aws_region.dr.name
    Environment = var.environment
    Promotable  = "true"
  })

  lifecycle {
    ignore_changes = [
      replicate_source_db
    ]
  }
}

# -----------------------------------------------------------------------------
# DynamoDB Global Table for Terraform State Locking
# -----------------------------------------------------------------------------

resource "aws_dynamodb_table" "terraform_lock_global" {
  count = var.enable_global_terraform_lock ? 1 : 0

  name         = var.terraform_lock_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "LockID"

  attribute {
    name = "LockID"
    type = "S"
  }

  replica {
    region_name    = data.aws_region.dr.name
    kms_key_arn    = aws_kms_key.backup_dr.arn
    point_in_time_recovery = true
  }

  server_side_encryption {
    enabled     = true
    kms_key_arn = aws_kms_key.backup_primary.arn
  }

  point_in_time_recovery {
    enabled = true
  }

  tags = merge(var.tags, {
    Name    = var.terraform_lock_table_name
    Purpose = "Terraform state locking with DR region access"
  })
}

# -----------------------------------------------------------------------------
# SNS Notifications for Backup Events
# -----------------------------------------------------------------------------

resource "aws_sns_topic" "dr_notifications" {
  name              = "${var.resource_prefix}-dr-notifications"
  kms_master_key_id = aws_kms_key.backup_primary.id

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-dr-notifications"
    Purpose = "DR and backup event notifications"
  })
}

resource "aws_sns_topic_policy" "dr_notifications" {
  arn = aws_sns_topic.dr_notifications.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowBackupPublish"
        Effect = "Allow"
        Principal = {
          Service = "backup.amazonaws.com"
        }
        Action   = "SNS:Publish"
        Resource = aws_sns_topic.dr_notifications.arn
      },
      {
        Sid    = "AllowCloudWatchPublish"
        Effect = "Allow"
        Principal = {
          Service = "cloudwatch.amazonaws.com"
        }
        Action   = "SNS:Publish"
        Resource = aws_sns_topic.dr_notifications.arn
      }
    ]
  })
}

# Email subscriptions for DR notifications
resource "aws_sns_topic_subscription" "dr_email" {
  for_each = toset(var.dr_notification_emails)

  topic_arn = aws_sns_topic.dr_notifications.arn
  protocol  = "email"
  endpoint  = each.value
}

# Backup vault notifications — primary
resource "aws_backup_vault_notifications" "primary" {
  backup_vault_name = aws_backup_vault.primary.name
  sns_topic_arn     = aws_sns_topic.dr_notifications.arn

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

# DR region SNS topic for DR vault events
resource "aws_sns_topic" "dr_notifications_dr_region" {
  provider          = aws.dr
  name              = "${var.resource_prefix}-dr-notifications"
  kms_master_key_id = aws_kms_key.backup_dr.id

  tags = merge(var.tags, {
    Name    = "${var.resource_prefix}-dr-notifications"
    Purpose = "DR backup event notifications (DR region)"
  })
}

resource "aws_sns_topic_policy" "dr_notifications_dr_region" {
  provider = aws.dr
  arn      = aws_sns_topic.dr_notifications_dr_region.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowBackupPublish"
        Effect = "Allow"
        Principal = {
          Service = "backup.amazonaws.com"
        }
        Action   = "SNS:Publish"
        Resource = aws_sns_topic.dr_notifications_dr_region.arn
      }
    ]
  })
}

resource "aws_backup_vault_notifications" "dr" {
  provider          = aws.dr
  backup_vault_name = aws_backup_vault.dr.name
  sns_topic_arn     = aws_sns_topic.dr_notifications_dr_region.arn

  backup_vault_events = [
    "BACKUP_JOB_COMPLETED",
    "BACKUP_JOB_FAILED",
    "RESTORE_JOB_COMPLETED",
    "RESTORE_JOB_FAILED",
    "COPY_JOB_SUCCESSFUL",
    "COPY_JOB_FAILED"
  ]
}

# -----------------------------------------------------------------------------
# CloudWatch Alarms for Backup Monitoring
# -----------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "rds_backup_failed" {
  alarm_name          = "${var.resource_prefix}-rds-backup-failed"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "NumberOfBackupJobsFailed"
  namespace           = "AWS/Backup"
  period              = 3600
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "RDS backup job failed in the last hour"
  alarm_actions       = [aws_sns_topic.dr_notifications.arn]
  ok_actions          = [aws_sns_topic.dr_notifications.arn]

  dimensions = {
    BackupVaultName = aws_backup_vault.primary.name
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "cross_region_copy_failed" {
  alarm_name          = "${var.resource_prefix}-cross-region-copy-failed"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "NumberOfCopyJobsFailed"
  namespace           = "AWS/Backup"
  period              = 3600
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Cross-region backup copy failed"
  alarm_actions       = [aws_sns_topic.dr_notifications.arn]
  ok_actions          = [aws_sns_topic.dr_notifications.arn]

  dimensions = {
    BackupVaultName = aws_backup_vault.primary.name
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "rpo_breach" {
  alarm_name          = "${var.resource_prefix}-rpo-breach"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "NumberOfBackupJobsCompleted"
  namespace           = "AWS/Backup"
  period              = 3600
  statistic           = "Sum"
  threshold           = 1
  alarm_description   = "No backup completed in the last 2 hours - potential RPO breach"
  alarm_actions       = [aws_sns_topic.dr_notifications.arn]

  dimensions = {
    BackupVaultName = aws_backup_vault.primary.name
  }

  tags = var.tags
}

# RDS replica lag alarm (production only)
resource "aws_cloudwatch_metric_alarm" "rds_replica_lag" {
  count = var.environment == "production" && var.rds_source_instance_arn != "" ? 1 : 0

  provider            = aws.dr
  alarm_name          = "${var.resource_prefix}-rds-replica-lag-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "ReplicaLag"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 300 # 5 minutes
  alarm_description   = "RDS DR replica lag exceeds 5 minutes"
  alarm_actions       = [aws_sns_topic.dr_notifications_dr_region.arn]

  dimensions = {
    DBInstanceIdentifier = aws_db_instance.dr_replica[0].identifier
  }

  tags = var.tags
}
