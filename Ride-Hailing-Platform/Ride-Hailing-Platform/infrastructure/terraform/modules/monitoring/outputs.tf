# ===========================================
# Monitoring Module Outputs (AWS CloudWatch)
# ===========================================

output "cloudwatch_log_group_app_name" {
  description = "CloudWatch log group name for application"
  value       = aws_cloudwatch_log_group.app.name
}

output "cloudwatch_log_group_app_arn" {
  description = "CloudWatch log group ARN for application"
  value       = aws_cloudwatch_log_group.app.arn
}

output "cloudwatch_log_group_eks_name" {
  description = "CloudWatch log group name for EKS"
  value       = aws_cloudwatch_log_group.eks.name
}

output "cloudwatch_log_group_eks_arn" {
  description = "CloudWatch log group ARN for EKS"
  value       = aws_cloudwatch_log_group.eks.arn
}

output "cloudwatch_dashboard_arn" {
  description = "CloudWatch dashboard ARN"
  value       = aws_cloudwatch_dashboard.main.dashboard_arn
}

output "sns_topic_alerts_arn" {
  description = "SNS topic ARN for alerts"
  value       = aws_sns_topic.alerts.arn
}

output "sns_topic_alerts_name" {
  description = "SNS topic name for alerts"
  value       = aws_sns_topic.alerts.name
}
