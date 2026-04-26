# ===========================================
# RideFlow CloudTrail Module - Outputs
# ===========================================

# ---------------------------------------------
# CloudTrail Trail Outputs
# ---------------------------------------------

output "trail_id" {
  description = "The ID of the CloudTrail trail"
  value       = aws_cloudtrail.main.id
}

output "trail_arn" {
  description = "The ARN of the CloudTrail trail"
  value       = aws_cloudtrail.main.arn
}

output "trail_name" {
  description = "The name of the CloudTrail trail"
  value       = aws_cloudtrail.main.name
}

output "trail_home_region" {
  description = "The home region of the CloudTrail trail"
  value       = aws_cloudtrail.main.home_region
}

# ---------------------------------------------
# S3 Bucket Outputs
# ---------------------------------------------

output "s3_bucket_id" {
  description = "The ID of the S3 bucket for CloudTrail logs"
  value       = aws_s3_bucket.cloudtrail.id
}

output "s3_bucket_arn" {
  description = "The ARN of the S3 bucket for CloudTrail logs"
  value       = aws_s3_bucket.cloudtrail.arn
}

output "s3_bucket_domain_name" {
  description = "The domain name of the S3 bucket"
  value       = aws_s3_bucket.cloudtrail.bucket_domain_name
}

output "s3_bucket_regional_domain_name" {
  description = "The regional domain name of the S3 bucket"
  value       = aws_s3_bucket.cloudtrail.bucket_regional_domain_name
}

output "access_logs_bucket_id" {
  description = "The ID of the S3 bucket for access logs (if enabled)"
  value       = var.enable_access_logging ? aws_s3_bucket.access_logs[0].id : null
}

output "access_logs_bucket_arn" {
  description = "The ARN of the S3 bucket for access logs (if enabled)"
  value       = var.enable_access_logging ? aws_s3_bucket.access_logs[0].arn : null
}

# ---------------------------------------------
# KMS Key Outputs
# ---------------------------------------------

output "kms_key_id" {
  description = "The ID of the KMS key for CloudTrail encryption"
  value       = aws_kms_key.cloudtrail.key_id
}

output "kms_key_arn" {
  description = "The ARN of the KMS key for CloudTrail encryption"
  value       = aws_kms_key.cloudtrail.arn
}

output "kms_key_alias" {
  description = "The alias of the KMS key"
  value       = aws_kms_alias.cloudtrail.name
}

# ---------------------------------------------
# CloudWatch Logs Outputs
# ---------------------------------------------

output "cloudwatch_log_group_name" {
  description = "The name of the CloudWatch Log Group for CloudTrail"
  value       = aws_cloudwatch_log_group.cloudtrail.name
}

output "cloudwatch_log_group_arn" {
  description = "The ARN of the CloudWatch Log Group for CloudTrail"
  value       = aws_cloudwatch_log_group.cloudtrail.arn
}

# ---------------------------------------------
# IAM Role Outputs
# ---------------------------------------------

output "cloudtrail_cloudwatch_role_arn" {
  description = "The ARN of the IAM role for CloudTrail to CloudWatch Logs delivery"
  value       = aws_iam_role.cloudtrail_cloudwatch.arn
}

output "cloudtrail_cloudwatch_role_name" {
  description = "The name of the IAM role for CloudTrail to CloudWatch Logs delivery"
  value       = aws_iam_role.cloudtrail_cloudwatch.name
}

# ---------------------------------------------
# CloudWatch Alarm Outputs
# ---------------------------------------------

output "alarm_arns" {
  description = "Map of CloudWatch alarm ARNs for security events"
  value = var.enable_security_alerts ? {
    unauthorized_api_calls    = aws_cloudwatch_metric_alarm.unauthorized_api_calls[0].arn
    root_account_usage        = aws_cloudwatch_metric_alarm.root_account_usage[0].arn
    iam_policy_changes        = aws_cloudwatch_metric_alarm.iam_policy_changes[0].arn
    cloudtrail_config_changes = aws_cloudwatch_metric_alarm.cloudtrail_config_changes[0].arn
    console_login_without_mfa = aws_cloudwatch_metric_alarm.console_login_without_mfa[0].arn
    security_group_changes    = aws_cloudwatch_metric_alarm.security_group_changes[0].arn
    nacl_changes              = aws_cloudwatch_metric_alarm.nacl_changes[0].arn
    vpc_changes               = aws_cloudwatch_metric_alarm.vpc_changes[0].arn
    kms_key_changes           = aws_cloudwatch_metric_alarm.kms_key_changes[0].arn
    s3_bucket_policy_changes  = aws_cloudwatch_metric_alarm.s3_bucket_policy_changes[0].arn
  } : {}
}

output "metric_filter_names" {
  description = "List of CloudWatch metric filter names"
  value = var.enable_security_alerts ? [
    aws_cloudwatch_log_metric_filter.unauthorized_api_calls[0].name,
    aws_cloudwatch_log_metric_filter.root_account_usage[0].name,
    aws_cloudwatch_log_metric_filter.iam_policy_changes[0].name,
    aws_cloudwatch_log_metric_filter.cloudtrail_config_changes[0].name,
    aws_cloudwatch_log_metric_filter.console_login_without_mfa[0].name,
    aws_cloudwatch_log_metric_filter.security_group_changes[0].name,
    aws_cloudwatch_log_metric_filter.nacl_changes[0].name,
    aws_cloudwatch_log_metric_filter.vpc_changes[0].name,
    aws_cloudwatch_log_metric_filter.kms_key_changes[0].name,
    aws_cloudwatch_log_metric_filter.s3_bucket_policy_changes[0].name,
  ] : []
}

# ---------------------------------------------
# Configuration Summary
# ---------------------------------------------

output "configuration_summary" {
  description = "Summary of the CloudTrail configuration"
  value = {
    trail_name                    = aws_cloudtrail.main.name
    is_multi_region               = var.is_multi_region_trail
    is_organization_trail         = var.is_organization_trail
    log_file_validation_enabled   = aws_cloudtrail.main.enable_log_file_validation
    encryption_enabled            = true
    cloudwatch_logs_enabled       = true
    insights_enabled              = var.enable_insights
    security_alerts_enabled       = var.enable_security_alerts
    s3_data_events_enabled        = var.enable_s3_data_events
    lambda_data_events_enabled    = var.enable_lambda_data_events
    access_logging_enabled        = var.enable_access_logging
    log_retention_days            = var.log_retention_days
    cloudwatch_log_retention_days = var.cloudwatch_log_retention_days
  }
}
