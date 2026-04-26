# ===========================================
# Backup Module Outputs (AWS Backup)
# ===========================================
# SRE-001 & SRE-002 ENHANCEMENTS:
# - Cross-region DR outputs
# - SLA metrics endpoints
# - Notification configuration
# ===========================================

# ---------------------------------------------
# Primary Vault Outputs
# ---------------------------------------------
output "backup_vault_arn" {
  description = "Primary backup vault ARN"
  value       = aws_backup_vault.main.arn
}

output "backup_vault_name" {
  description = "Primary backup vault name"
  value       = aws_backup_vault.main.name
}

output "backup_vault_recovery_points" {
  description = "Primary vault recovery points count"
  value       = aws_backup_vault.main.recovery_points
}

# ---------------------------------------------
# DR Vault Outputs
# ---------------------------------------------
output "dr_backup_vault_arn" {
  description = "DR backup vault ARN"
  value       = aws_backup_vault.dr.arn
}

output "dr_backup_vault_name" {
  description = "DR backup vault name"
  value       = aws_backup_vault.dr.name
}

output "dr_backup_vault_region" {
  description = "DR backup vault region"
  value       = var.dr_region
}

# ---------------------------------------------
# Backup Plan Outputs
# ---------------------------------------------
output "backup_plan_id" {
  description = "Backup plan ID"
  value       = aws_backup_plan.main.id
}

output "backup_plan_arn" {
  description = "Backup plan ARN"
  value       = aws_backup_plan.main.arn
}

output "backup_plan_version" {
  description = "Backup plan version"
  value       = aws_backup_plan.main.version
}

# ---------------------------------------------
# IAM Role Outputs
# ---------------------------------------------
output "backup_role_arn" {
  description = "IAM role ARN for backup operations"
  value       = aws_iam_role.backup.arn
}

output "backup_role_name" {
  description = "IAM role name for backup operations"
  value       = aws_iam_role.backup.name
}

# ---------------------------------------------
# Notification Outputs
# ---------------------------------------------
output "backup_notifications_topic_arn" {
  description = "SNS topic ARN for backup notifications"
  value       = aws_sns_topic.backup_notifications.arn
}

output "backup_notifications_topic_name" {
  description = "SNS topic name for backup notifications"
  value       = aws_sns_topic.backup_notifications.name
}

# ---------------------------------------------
# Report Plan Outputs
# ---------------------------------------------
output "backup_jobs_report_arn" {
  description = "Backup jobs report plan ARN"
  value       = aws_backup_report_plan.backup_jobs.arn
}

output "restore_jobs_report_arn" {
  description = "Restore jobs report plan ARN"
  value       = aws_backup_report_plan.restore_jobs.arn
}

output "copy_jobs_report_arn" {
  description = "Copy jobs report plan ARN"
  value       = aws_backup_report_plan.copy_jobs.arn
}

# ---------------------------------------------
# CloudWatch Alarm Outputs
# ---------------------------------------------
output "backup_failed_alarm_arn" {
  description = "CloudWatch alarm ARN for backup failures"
  value       = aws_cloudwatch_metric_alarm.backup_job_failed.arn
}

output "copy_failed_alarm_arn" {
  description = "CloudWatch alarm ARN for copy failures"
  value       = aws_cloudwatch_metric_alarm.copy_job_failed.arn
}

output "rpo_breach_alarm_arn" {
  description = "CloudWatch alarm ARN for RPO breaches"
  value       = aws_cloudwatch_metric_alarm.backup_rpo_breach.arn
}

# ---------------------------------------------
# SLA Configuration Outputs
# ---------------------------------------------
output "sla_configuration" {
  description = "SLA configuration for backups"
  value = {
    rto_target_hours             = var.rto_target_hours
    rpo_target_hours             = var.rpo_target_hours
    primary_retention_days       = var.backup_retention_days
    dr_retention_days            = var.dr_backup_retention_days
    hourly_retention_days        = var.hourly_backup_retention_days
    weekly_retention_days        = var.weekly_backup_retention_days
    monthly_retention_days       = var.monthly_backup_retention_days
    cross_region_enabled         = true
    primary_region               = var.primary_region
    dr_region                    = var.dr_region
  }
}
