# =============================================================================
# RideFlow Disaster Recovery Module — Outputs
# =============================================================================

# -----------------------------------------------------------------------------
# Backup Vault Outputs
# -----------------------------------------------------------------------------

output "primary_vault_arn" {
  description = "ARN of the primary backup vault"
  value       = aws_backup_vault.primary.arn
}

output "primary_vault_name" {
  description = "Name of the primary backup vault"
  value       = aws_backup_vault.primary.name
}

output "dr_vault_arn" {
  description = "ARN of the DR backup vault"
  value       = aws_backup_vault.dr.arn
}

output "dr_vault_name" {
  description = "Name of the DR backup vault"
  value       = aws_backup_vault.dr.name
}

# -----------------------------------------------------------------------------
# KMS Key Outputs
# -----------------------------------------------------------------------------

output "primary_kms_key_arn" {
  description = "ARN of the primary region KMS key"
  value       = aws_kms_key.backup_primary.arn
}

output "dr_kms_key_arn" {
  description = "ARN of the DR region KMS key"
  value       = aws_kms_key.backup_dr.arn
}

# -----------------------------------------------------------------------------
# Backup Plan Outputs
# -----------------------------------------------------------------------------

output "rds_backup_plan_id" {
  description = "ID of the RDS backup plan"
  value       = aws_backup_plan.rds.id
}

output "rds_backup_plan_arn" {
  description = "ARN of the RDS backup plan"
  value       = aws_backup_plan.rds.arn
}

output "ebs_backup_plan_id" {
  description = "ID of the EBS backup plan"
  value       = aws_backup_plan.ebs.id
}

output "ebs_backup_plan_arn" {
  description = "ARN of the EBS backup plan"
  value       = aws_backup_plan.ebs.arn
}

# -----------------------------------------------------------------------------
# IAM Role Outputs
# -----------------------------------------------------------------------------

output "backup_role_arn" {
  description = "ARN of the IAM role used by AWS Backup"
  value       = aws_iam_role.backup.arn
}

output "backup_role_name" {
  description = "Name of the IAM role used by AWS Backup"
  value       = aws_iam_role.backup.name
}

output "s3_replication_role_arn" {
  description = "ARN of the IAM role used for S3 cross-region replication"
  value       = aws_iam_role.s3_replication.arn
}

# -----------------------------------------------------------------------------
# SNS Outputs
# -----------------------------------------------------------------------------

output "dr_notifications_topic_arn" {
  description = "ARN of the SNS topic for DR notifications (primary region)"
  value       = aws_sns_topic.dr_notifications.arn
}

output "dr_notifications_topic_name" {
  description = "Name of the SNS topic for DR notifications (primary region)"
  value       = aws_sns_topic.dr_notifications.name
}

output "dr_notifications_dr_region_topic_arn" {
  description = "ARN of the SNS topic for DR notifications (DR region)"
  value       = aws_sns_topic.dr_notifications_dr_region.arn
}

# -----------------------------------------------------------------------------
# RDS Replica Outputs
# -----------------------------------------------------------------------------

output "dr_rds_replica_endpoint" {
  description = "Endpoint of the DR RDS read replica (production only)"
  value       = var.environment == "production" && var.rds_source_instance_arn != "" ? aws_db_instance.dr_replica[0].endpoint : ""
}

output "dr_rds_replica_arn" {
  description = "ARN of the DR RDS read replica (production only)"
  value       = var.environment == "production" && var.rds_source_instance_arn != "" ? aws_db_instance.dr_replica[0].arn : ""
}

output "dr_rds_replica_identifier" {
  description = "Identifier of the DR RDS read replica (production only)"
  value       = var.environment == "production" && var.rds_source_instance_arn != "" ? aws_db_instance.dr_replica[0].identifier : ""
}

# -----------------------------------------------------------------------------
# DynamoDB Global Table Outputs
# -----------------------------------------------------------------------------

output "terraform_lock_table_name" {
  description = "Name of the DynamoDB global table for Terraform state locking"
  value       = var.enable_global_terraform_lock ? aws_dynamodb_table.terraform_lock_global[0].name : ""
}

output "terraform_lock_table_arn" {
  description = "ARN of the DynamoDB global table for Terraform state locking"
  value       = var.enable_global_terraform_lock ? aws_dynamodb_table.terraform_lock_global[0].arn : ""
}

# -----------------------------------------------------------------------------
# CloudWatch Alarm Outputs
# -----------------------------------------------------------------------------

output "backup_failed_alarm_arn" {
  description = "ARN of the CloudWatch alarm for backup failures"
  value       = aws_cloudwatch_metric_alarm.rds_backup_failed.arn
}

output "copy_failed_alarm_arn" {
  description = "ARN of the CloudWatch alarm for cross-region copy failures"
  value       = aws_cloudwatch_metric_alarm.cross_region_copy_failed.arn
}

output "rpo_breach_alarm_arn" {
  description = "ARN of the CloudWatch alarm for RPO breaches"
  value       = aws_cloudwatch_metric_alarm.rpo_breach.arn
}

# -----------------------------------------------------------------------------
# Summary Output
# -----------------------------------------------------------------------------

output "dr_configuration" {
  description = "Summary of the DR configuration"
  value = {
    primary_region              = data.aws_region.primary.name
    dr_region                   = data.aws_region.dr.name
    environment                 = var.environment
    rds_backup_retention = {
      hourly  = "24 snapshots (1 day)"
      daily   = "30 days"
      weekly  = "12 weeks (84 days)"
      monthly = "12 months (365 days)"
    }
    ebs_backup_retention = {
      daily = "7 days"
    }
    cross_region_replication     = true
    rds_read_replica_enabled     = var.environment == "production" && var.rds_source_instance_arn != ""
    global_terraform_lock        = var.enable_global_terraform_lock
    vault_lock_enabled           = var.enable_vault_lock
    notification_emails          = var.dr_notification_emails
  }
}
