# ===========================================
# RideFlow Budgets Module
# AWS Budgets and Cost Alerts
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "budgets"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  # Calculate daily budget from monthly
  daily_budget = var.monthly_budget / 30
}

# ===========================================
# SNS TOPIC FOR BUDGET ALERTS
# ===========================================

resource "aws_sns_topic" "budget_alerts" {
  name              = "${var.resource_prefix}-budget-alerts"
  kms_master_key_id = var.kms_key_id != "" ? var.kms_key_id : "alias/aws/sns"

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-budget-alerts"
  })
}

resource "aws_sns_topic_policy" "budget_alerts" {
  arn = aws_sns_topic.budget_alerts.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "BudgetAlertsPolicy"
    Statement = [
      {
        Sid    = "AllowBudgetsPublish"
        Effect = "Allow"
        Principal = {
          Service = "budgets.amazonaws.com"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.budget_alerts.arn
      }
    ]
  })
}

resource "aws_sns_topic_subscription" "budget_email" {
  for_each = toset(var.alert_emails)

  topic_arn = aws_sns_topic.budget_alerts.arn
  protocol  = "email"
  endpoint  = each.value
}

# ===========================================
# OVERALL MONTHLY BUDGET
# ===========================================

resource "aws_budgets_budget" "monthly_total" {
  name              = "${var.resource_prefix}-monthly-total"
  budget_type       = "COST"
  limit_amount      = tostring(var.monthly_budget)
  limit_unit        = "USD"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "TagKeyValue"
    values = ["user:Environment$${var.environment}"]
  }

  # 50% forecast notification
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 50
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  # 75% actual notification
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 75
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  # 90% actual notification
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 90
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  # 100% actual notification
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# ===========================================
# DAILY BUDGET (Anomaly Detection)
# ===========================================

resource "aws_budgets_budget" "daily" {
  name              = "${var.resource_prefix}-daily"
  budget_type       = "COST"
  limit_amount      = tostring(local.daily_budget)
  limit_unit        = "USD"
  time_unit         = "DAILY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "TagKeyValue"
    values = ["user:Environment$${var.environment}"]
  }

  # 150% daily threshold (spike detection)
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 150
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  # 200% daily threshold (critical spike)
  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 200
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# ===========================================
# SERVICE-SPECIFIC BUDGETS
# ===========================================

# EC2/EKS Compute Budget
resource "aws_budgets_budget" "compute" {
  name              = "${var.resource_prefix}-compute"
  budget_type       = "COST"
  limit_amount      = tostring(var.compute_budget)
  limit_unit        = "USD"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "Service"
    values = ["Amazon Elastic Compute Cloud - Compute", "Amazon Elastic Kubernetes Service"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# Database Budget
resource "aws_budgets_budget" "database" {
  name              = "${var.resource_prefix}-database"
  budget_type       = "COST"
  limit_amount      = tostring(var.database_budget)
  limit_unit        = "USD"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "Service"
    values = ["Amazon Relational Database Service", "Amazon ElastiCache", "Amazon DynamoDB"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# Data Transfer Budget
resource "aws_budgets_budget" "data_transfer" {
  name              = "${var.resource_prefix}-data-transfer"
  budget_type       = "COST"
  limit_amount      = tostring(var.data_transfer_budget)
  limit_unit        = "USD"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "UsageType"
    values = ["DataTransfer-Out-Bytes", "USE1-DataTransfer-Out-Bytes"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 75
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# Lambda Budget
resource "aws_budgets_budget" "lambda" {
  count = var.lambda_budget > 0 ? 1 : 0

  name              = "${var.resource_prefix}-lambda"
  budget_type       = "COST"
  limit_amount      = tostring(var.lambda_budget)
  limit_unit        = "USD"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "Service"
    values = ["AWS Lambda"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# ===========================================
# USAGE BUDGETS
# ===========================================

# EC2 Hours Budget
resource "aws_budgets_budget" "ec2_hours" {
  count = var.ec2_hours_budget > 0 ? 1 : 0

  name              = "${var.resource_prefix}-ec2-hours"
  budget_type       = "USAGE"
  limit_amount      = tostring(var.ec2_hours_budget)
  limit_unit        = "Hrs"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "Service"
    values = ["Amazon Elastic Compute Cloud - Compute"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
  }

  tags = local.default_tags
}

# ===========================================
# SAVINGS PLANS COVERAGE BUDGET
# ===========================================

resource "aws_budgets_budget" "savings_coverage" {
  count = var.enable_savings_coverage_budget ? 1 : 0

  name              = "${var.resource_prefix}-savings-coverage"
  budget_type       = "SAVINGS_PLANS_COVERAGE"
  limit_amount      = tostring(var.savings_coverage_threshold)
  limit_unit        = "PERCENTAGE"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_types {
    include_credit             = false
    include_discount           = true
    include_other_subscription = true
    include_recurring          = true
    include_refund             = false
    include_subscription       = true
    include_support            = true
    include_tax                = false
    include_upfront            = true
    use_blended                = false
  }

  notification {
    comparison_operator        = "LESS_THAN"
    threshold                  = var.savings_coverage_threshold
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# ===========================================
# RESERVED INSTANCE UTILIZATION BUDGET
# ===========================================

resource "aws_budgets_budget" "ri_utilization" {
  count = var.enable_ri_utilization_budget ? 1 : 0

  name              = "${var.resource_prefix}-ri-utilization"
  budget_type       = "RI_UTILIZATION"
  limit_amount      = tostring(var.ri_utilization_threshold)
  limit_unit        = "PERCENTAGE"
  time_unit         = "MONTHLY"
  time_period_start = var.budget_start_date

  cost_filter {
    name   = "Service"
    values = ["Amazon Relational Database Service", "Amazon ElastiCache", "Amazon Elastic Compute Cloud - Compute"]
  }

  notification {
    comparison_operator        = "LESS_THAN"
    threshold                  = var.ri_utilization_threshold
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.alert_emails
    subscriber_sns_topic_arns  = [aws_sns_topic.budget_alerts.arn]
  }

  tags = local.default_tags
}

# ===========================================
# COST ANOMALY DETECTION
# ===========================================

resource "aws_ce_anomaly_monitor" "main" {
  name              = "${var.resource_prefix}-anomaly-monitor"
  monitor_type      = "DIMENSIONAL"
  monitor_dimension = "SERVICE"

  tags = local.default_tags
}

resource "aws_ce_anomaly_subscription" "main" {
  name      = "${var.resource_prefix}-anomaly-subscription"
  frequency = var.anomaly_alert_frequency

  monitor_arn_list = [aws_ce_anomaly_monitor.main.arn]

  subscriber {
    type    = "SNS"
    address = aws_sns_topic.budget_alerts.arn
  }

  dynamic "subscriber" {
    for_each = toset(var.alert_emails)
    content {
      type    = "EMAIL"
      address = subscriber.value
    }
  }

  threshold_expression {
    dimension {
      key           = "ANOMALY_TOTAL_IMPACT_ABSOLUTE"
      values        = [tostring(var.anomaly_threshold_amount)]
      match_options = ["GREATER_THAN_OR_EQUAL"]
    }
  }

  tags = local.default_tags
}

# ===========================================
# BUDGET ACTIONS (Auto-remediation)
# ===========================================

resource "aws_budgets_budget_action" "stop_ec2" {
  count = var.enable_auto_remediation ? 1 : 0

  budget_name        = aws_budgets_budget.monthly_total.name
  action_type        = "RUN_SSM_DOCUMENTS"
  approval_model     = "AUTOMATIC"
  notification_type  = "ACTUAL"

  action_threshold {
    action_threshold_type  = "PERCENTAGE"
    action_threshold_value = var.auto_remediation_threshold
  }

  definition {
    ssm_action_definition {
      action_sub_type = "STOP_EC2_INSTANCES"
      region          = data.aws_region.current.name
      instance_ids    = var.remediation_ec2_instances
    }
  }

  execution_role_arn = aws_iam_role.budget_action[0].arn

  subscriber {
    subscription_type = "SNS"
    address           = aws_sns_topic.budget_alerts.arn
  }
}

# IAM Role for Budget Actions
resource "aws_iam_role" "budget_action" {
  count = var.enable_auto_remediation ? 1 : 0

  name = "${var.resource_prefix}-budget-action-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "budgets.amazonaws.com"
      }
      Action = "sts:AssumeRole"
    }]
  })

  tags = local.default_tags
}

resource "aws_iam_role_policy" "budget_action" {
  count = var.enable_auto_remediation ? 1 : 0

  name = "${var.resource_prefix}-budget-action-policy"
  role = aws_iam_role.budget_action[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ec2:StopInstances"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "ec2:ResourceTag/Environment" = var.environment
          }
        }
      },
      {
        Effect = "Allow"
        Action = [
          "ssm:StartAutomationExecution"
        ]
        Resource = "*"
      }
    ]
  })
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}
