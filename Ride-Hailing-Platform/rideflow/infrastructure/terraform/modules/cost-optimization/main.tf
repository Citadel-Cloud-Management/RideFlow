# ===========================================
# RideFlow Cost Optimization Module
# Comprehensive AWS cost management resources
# ===========================================

locals {
  cost_tags = merge(var.tags, {
    CostCenter    = "rideflow-cost-optimization"
    Environment   = var.environment
    ManagedBy     = "terraform"
    CostOptimized = "true"
  })
}

# ===========================================
# S3 Lifecycle Rules for Logs and Backups
# ===========================================

resource "aws_s3_bucket_lifecycle_configuration" "logs" {
  bucket = var.logs_bucket_id

  rule {
    id     = "transition-to-ia"
    status = "Enabled"

    filter {
      prefix = "logs/"
    }

    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 90
      storage_class = "GLACIER"
    }

    expiration {
      days = var.environment == "prod" ? 365 : 90
    }

    noncurrent_version_transition {
      noncurrent_days = 30
      storage_class   = "GLACIER"
    }

    noncurrent_version_expiration {
      noncurrent_days = 90
    }
  }

  rule {
    id     = "abort-incomplete-multipart"
    status = "Enabled"

    filter {
      prefix = ""
    }

    abort_incomplete_multipart_upload {
      days_after_initiation = 7
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "backups" {
  count  = var.backups_bucket_id != "" ? 1 : 0
  bucket = var.backups_bucket_id

  rule {
    id     = "backup-lifecycle"
    status = "Enabled"

    filter {
      prefix = "backups/"
    }

    transition {
      days          = 7
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 30
      storage_class = "GLACIER"
    }

    transition {
      days          = 90
      storage_class = "DEEP_ARCHIVE"
    }

    expiration {
      days = var.environment == "prod" ? 2555 : 365  # 7 years for prod
    }
  }

  rule {
    id     = "delete-old-versions"
    status = "Enabled"

    filter {
      prefix = ""
    }

    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }
}

# ===========================================
# CloudWatch Log Retention Policies
# ===========================================

resource "aws_cloudwatch_log_group" "eks_cluster" {
  name              = "/aws/eks/rideflow-${var.environment}/cluster"
  retention_in_days = var.environment == "prod" ? 30 : 7

  tags = local.cost_tags
}

resource "aws_cloudwatch_log_group" "application" {
  for_each = toset(var.service_names)

  name              = "/aws/rideflow/${var.environment}/${each.value}"
  retention_in_days = var.environment == "prod" ? 30 : 7

  tags = merge(local.cost_tags, {
    Service = each.value
  })
}

# Lambda logs retention
resource "aws_cloudwatch_log_group" "lambda" {
  for_each = toset(var.lambda_function_names)

  name              = "/aws/lambda/${each.value}"
  retention_in_days = var.environment == "prod" ? 14 : 3

  tags = local.cost_tags
}

# ===========================================
# Cost Allocation Tags Policy
# ===========================================

resource "aws_ce_cost_allocation_tag" "environment" {
  tag_key = "Environment"
  status  = "Active"
}

resource "aws_ce_cost_allocation_tag" "cost_center" {
  tag_key = "CostCenter"
  status  = "Active"
}

resource "aws_ce_cost_allocation_tag" "service" {
  tag_key = "Service"
  status  = "Active"
}

resource "aws_ce_cost_allocation_tag" "workload_tier" {
  tag_key = "WorkloadTier"
  status  = "Active"
}

# ===========================================
# Cost Anomaly Detection
# ===========================================

resource "aws_ce_anomaly_monitor" "service" {
  name              = "rideflow-service-anomaly-monitor-${var.environment}"
  monitor_type      = "DIMENSIONAL"
  monitor_dimension = "SERVICE"

  tags = local.cost_tags
}

resource "aws_ce_anomaly_monitor" "cost_category" {
  name         = "rideflow-cost-category-monitor-${var.environment}"
  monitor_type = "CUSTOM"

  monitor_specification = jsonencode({
    And = null
    Or  = null
    Not = null
    Dimensions = {
      Key          = "LINKED_ACCOUNT"
      Values       = [var.aws_account_id]
      MatchOptions = ["EQUALS"]
    }
    Tags           = null
    CostCategories = null
  })

  tags = local.cost_tags
}

resource "aws_ce_anomaly_subscription" "alerts" {
  name      = "rideflow-anomaly-alerts-${var.environment}"
  frequency = "DAILY"

  monitor_arn_list = [
    aws_ce_anomaly_monitor.service.arn,
    aws_ce_anomaly_monitor.cost_category.arn
  ]

  subscriber {
    type    = "SNS"
    address = var.cost_alert_sns_topic_arn
  }

  threshold_expression {
    dimension {
      key           = "ANOMALY_TOTAL_IMPACT_PERCENTAGE"
      values        = [var.cost_anomaly_threshold_percentage]
      match_options = ["GREATER_THAN_OR_EQUAL"]
    }
  }

  tags = local.cost_tags
}

# ===========================================
# AWS Budgets
# ===========================================

resource "aws_budgets_budget" "monthly" {
  name              = "rideflow-monthly-budget-${var.environment}"
  budget_type       = "COST"
  limit_amount      = var.monthly_budget_amount
  limit_unit        = "USD"
  time_unit         = "MONTHLY"
  time_period_start = "2024-01-01_00:00"

  cost_filter {
    name   = "TagKeyValue"
    values = ["user:Environment$${var.environment}"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 50
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = var.budget_alert_emails
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.budget_alert_emails
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.budget_alert_emails
  }

  tags = local.cost_tags
}

resource "aws_budgets_budget" "daily" {
  name              = "rideflow-daily-budget-${var.environment}"
  budget_type       = "COST"
  limit_amount      = var.monthly_budget_amount / 30
  limit_unit        = "USD"
  time_unit         = "DAILY"
  time_period_start = "2024-01-01_00:00"

  cost_filter {
    name   = "TagKeyValue"
    values = ["user:Environment$${var.environment}"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 150
    threshold_type             = "PERCENTAGE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = var.budget_alert_emails
  }

  tags = local.cost_tags
}

# ===========================================
# Compute Optimizer Recommendations
# ===========================================

resource "aws_compute_optimizer_enrollment_status" "main" {
  status                         = "Active"
  include_member_accounts        = true
}

# ===========================================
# Trusted Advisor Checks (requires Business/Enterprise Support)
# ===========================================

# Note: Trusted Advisor is accessed via AWS Support API
# These are placeholder resources for reference

# ===========================================
# Cost Explorer Reports
# ===========================================

resource "aws_ce_cost_category" "workload_tier" {
  name = "RideFlowWorkloadTier-${var.environment}"

  rule {
    value = "Critical"
    rule {
      tags {
        key           = "WorkloadTier"
        values        = ["critical"]
        match_options = ["EQUALS"]
      }
    }
  }

  rule {
    value = "Standard"
    rule {
      tags {
        key           = "WorkloadTier"
        values        = ["standard"]
        match_options = ["EQUALS"]
      }
    }
  }

  rule {
    value = "AI-ML"
    rule {
      tags {
        key           = "WorkloadTier"
        values        = ["ai-ml"]
        match_options = ["EQUALS"]
      }
    }
  }

  rule {
    value = "Untagged"
    rule {
      not {
        tags {
          key           = "WorkloadTier"
          values        = ["critical", "standard", "ai-ml"]
          match_options = ["EQUALS"]
        }
      }
    }
  }

  default_value = "Uncategorized"

  tags = local.cost_tags
}

# ===========================================
# Savings Plans Recommendations
# Note: Document recommendations - actual purchases are manual
# ===========================================

# Savings Plans Recommendations are generated by AWS Cost Explorer
# Review recommendations at: https://console.aws.amazon.com/cost-management/home#/savings-plans/recommendations

# Recommended approach for RideFlow:
# 1. Start with No Upfront, 1-year Compute Savings Plans for predictable baseline
# 2. Use EC2 Instance Savings Plans for steady-state critical workloads
# 3. Reserve approximately 60-70% of baseline compute with Savings Plans
# 4. Use Spot Instances for variable/non-critical workloads (remaining 30-40%)

# ===========================================
# Reserved Capacity Documentation
# ===========================================

# RDS Reserved Instances recommendations:
# - Production: 1-year, All Upfront for primary database
# - Consider Multi-AZ reserved for production databases
#
# ElastiCache Reserved Nodes:
# - 1-year reserved for production Redis clusters
#
# Review at: https://console.aws.amazon.com/cost-management/home#/reservations/recommendations
