# ===========================================
# Cost Optimization Module Outputs
# ===========================================

output "anomaly_monitor_arns" {
  description = "ARNs of cost anomaly monitors"
  value = {
    service       = aws_ce_anomaly_monitor.service.arn
    cost_category = aws_ce_anomaly_monitor.cost_category.arn
  }
}

output "anomaly_subscription_arn" {
  description = "ARN of cost anomaly subscription"
  value       = aws_ce_anomaly_subscription.alerts.arn
}

output "monthly_budget_id" {
  description = "ID of monthly budget"
  value       = aws_budgets_budget.monthly.id
}

output "daily_budget_id" {
  description = "ID of daily budget"
  value       = aws_budgets_budget.daily.id
}

output "cost_category_arn" {
  description = "ARN of workload tier cost category"
  value       = aws_ce_cost_category.workload_tier.arn
}

output "cloudwatch_log_groups" {
  description = "Map of CloudWatch log groups created"
  value = {
    eks_cluster = aws_cloudwatch_log_group.eks_cluster.name
    application = { for k, v in aws_cloudwatch_log_group.application : k => v.name }
    lambda      = { for k, v in aws_cloudwatch_log_group.lambda : k => v.name }
  }
}
