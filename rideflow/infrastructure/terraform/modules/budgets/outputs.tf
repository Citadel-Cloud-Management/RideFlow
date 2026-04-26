# ===========================================
# RideFlow Budgets Module Outputs
# ===========================================

# ===========================================
# SNS TOPIC
# ===========================================

output "alerts_sns_topic_arn" {
  description = "ARN of the SNS topic for budget alerts"
  value       = aws_sns_topic.budget_alerts.arn
}

output "alerts_sns_topic_name" {
  description = "Name of the SNS topic for budget alerts"
  value       = aws_sns_topic.budget_alerts.name
}

# ===========================================
# BUDGET NAMES
# ===========================================

output "monthly_budget_name" {
  description = "Name of the monthly total budget"
  value       = aws_budgets_budget.monthly_total.name
}

output "daily_budget_name" {
  description = "Name of the daily budget"
  value       = aws_budgets_budget.daily.name
}

output "compute_budget_name" {
  description = "Name of the compute budget"
  value       = aws_budgets_budget.compute.name
}

output "database_budget_name" {
  description = "Name of the database budget"
  value       = aws_budgets_budget.database.name
}

output "data_transfer_budget_name" {
  description = "Name of the data transfer budget"
  value       = aws_budgets_budget.data_transfer.name
}

output "lambda_budget_name" {
  description = "Name of the Lambda budget"
  value       = try(aws_budgets_budget.lambda[0].name, "")
}

# ===========================================
# BUDGET IDS
# ===========================================

output "budget_ids" {
  description = "Map of all budget IDs"
  value = {
    monthly_total = aws_budgets_budget.monthly_total.id
    daily         = aws_budgets_budget.daily.id
    compute       = aws_budgets_budget.compute.id
    database      = aws_budgets_budget.database.id
    data_transfer = aws_budgets_budget.data_transfer.id
    lambda        = try(aws_budgets_budget.lambda[0].id, "")
    ec2_hours     = try(aws_budgets_budget.ec2_hours[0].id, "")
  }
}

# ===========================================
# ANOMALY DETECTION
# ===========================================

output "anomaly_monitor_arn" {
  description = "ARN of the cost anomaly monitor"
  value       = aws_ce_anomaly_monitor.main.arn
}

output "anomaly_subscription_arn" {
  description = "ARN of the cost anomaly subscription"
  value       = aws_ce_anomaly_subscription.main.arn
}

# ===========================================
# SAVINGS & RESERVED INSTANCES
# ===========================================

output "savings_coverage_budget_name" {
  description = "Name of the Savings Plans coverage budget"
  value       = try(aws_budgets_budget.savings_coverage[0].name, "")
}

output "ri_utilization_budget_name" {
  description = "Name of the Reserved Instance utilization budget"
  value       = try(aws_budgets_budget.ri_utilization[0].name, "")
}

# ===========================================
# BUDGET LIMITS
# ===========================================

output "budget_limits" {
  description = "Summary of all budget limits"
  value = {
    monthly_total   = var.monthly_budget
    daily           = local.daily_budget
    compute         = var.compute_budget
    database        = var.database_budget
    data_transfer   = var.data_transfer_budget
    lambda          = var.lambda_budget
  }
}

# ===========================================
# AUTO-REMEDIATION
# ===========================================

output "budget_action_id" {
  description = "ID of the budget action for auto-remediation"
  value       = try(aws_budgets_budget_action.stop_ec2[0].id, "")
}

output "budget_action_role_arn" {
  description = "ARN of the IAM role for budget actions"
  value       = try(aws_iam_role.budget_action[0].arn, "")
}
