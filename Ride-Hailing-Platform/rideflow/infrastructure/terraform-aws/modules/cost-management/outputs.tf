# ===========================================
# Cost Management Module Outputs
# ===========================================

output "budget_name" {
  description = "Monthly budget name"
  value       = aws_budgets_budget.monthly.name
}

output "budget_id" {
  description = "Monthly budget ID"
  value       = aws_budgets_budget.monthly.id
}

output "anomaly_monitor_arn" {
  description = "Cost anomaly monitor ARN"
  value       = var.enable_anomaly_detection ? aws_ce_anomaly_monitor.service[0].arn : null
}

output "anomaly_subscription_arn" {
  description = "Cost anomaly subscription ARN"
  value       = var.enable_anomaly_detection ? aws_ce_anomaly_subscription.main[0].arn : null
}

output "cost_alerts_sns_topic_arn" {
  description = "Cost alerts SNS topic ARN"
  value       = aws_sns_topic.cost_alerts.arn
}

output "cost_reporter_function_arn" {
  description = "Cost reporter Lambda function ARN"
  value       = var.enable_cost_reporting ? aws_lambda_function.cost_reporter[0].arn : null
}

output "auto_shutdown_function_arn" {
  description = "Auto-shutdown Lambda function ARN"
  value       = var.enable_auto_shutdown ? aws_lambda_function.auto_shutdown[0].arn : null
}
