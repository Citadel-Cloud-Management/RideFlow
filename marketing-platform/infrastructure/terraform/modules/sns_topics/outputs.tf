################################################################################
# SNS Topics Module - Outputs
################################################################################

output "topic_arns" {
  description = "Map of topic names to their ARNs"
  value       = { for k, v in aws_sns_topic.this : k => v.arn }
}

output "topic_names" {
  description = "Map of topic keys to their full topic names"
  value       = { for k, v in aws_sns_topic.this : k => v.name }
}

output "topic_ids" {
  description = "Map of topic names to their IDs (same as ARNs for SNS)"
  value       = { for k, v in aws_sns_topic.this : k => v.id }
}

################################################################################
# Individual Topic ARN Outputs (for convenience)
################################################################################

output "content_published_topic_arn" {
  description = "ARN of the content-published topic"
  value       = try(aws_sns_topic.this["content-published"].arn, null)
}

output "campaign_completed_topic_arn" {
  description = "ARN of the campaign-completed topic"
  value       = try(aws_sns_topic.this["campaign-completed"].arn, null)
}

output "seo_report_ready_topic_arn" {
  description = "ARN of the seo-report-ready topic"
  value       = try(aws_sns_topic.this["seo-report-ready"].arn, null)
}

output "analytics_aggregated_topic_arn" {
  description = "ARN of the analytics-aggregated topic"
  value       = try(aws_sns_topic.this["analytics-aggregated"].arn, null)
}

output "user_actions_topic_arn" {
  description = "ARN of the user-actions topic"
  value       = try(aws_sns_topic.this["user-actions"].arn, null)
}

output "system_alerts_topic_arn" {
  description = "ARN of the system-alerts topic"
  value       = try(aws_sns_topic.this["system-alerts"].arn, null)
}

################################################################################
# Delivery Status Logging Outputs
################################################################################

output "delivery_status_role_arn" {
  description = "ARN of the IAM role used for delivery status logging"
  value       = try(aws_iam_role.sns_delivery_status[0].arn, null)
}

output "delivery_status_log_group_names" {
  description = "Map of topic names to their delivery status CloudWatch Log Group names"
  value       = { for k, v in aws_cloudwatch_log_group.sns_delivery_status : k => v.name }
}

output "delivery_status_log_group_arns" {
  description = "Map of topic names to their delivery status CloudWatch Log Group ARNs"
  value       = { for k, v in aws_cloudwatch_log_group.sns_delivery_status : k => v.arn }
}

################################################################################
# Summary Output
################################################################################

output "topics_summary" {
  description = "Summary of all created topics with their details"
  value = {
    for k, v in aws_sns_topic.this : k => {
      arn        = v.arn
      name       = v.name
      kms_key_id = v.kms_master_key_id
    }
  }
}
