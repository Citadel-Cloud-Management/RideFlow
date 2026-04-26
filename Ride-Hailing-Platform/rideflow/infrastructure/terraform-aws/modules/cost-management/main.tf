# ===========================================
# Cost Management Module
# AWS Budgets, Cost Anomaly Detection, Optimization
# ===========================================

# ===========================================
# AWS BUDGETS
# ===========================================

resource "aws_budgets_budget" "monthly" {
  name         = "${var.resource_prefix}-monthly-budget"
  budget_type  = "COST"
  limit_amount = var.monthly_budget_amount
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "TagKeyValue"
    values = ["Environment$${var.environment}"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = var.budget_alert_threshold
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_email_addresses = var.budget_notification_emails
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type            = "PERCENTAGE"
    notification_type         = "FORECASTED"
    subscriber_email_addresses = var.budget_notification_emails
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 90
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_email_addresses = var.budget_notification_emails
    subscriber_sns_topic_arns  = var.budget_sns_topic_arns
  }

  tags = var.tags
}

# Budget for EC2 specifically
resource "aws_budgets_budget" "ec2" {
  name         = "${var.resource_prefix}-ec2-budget"
  budget_type  = "COST"
  limit_amount = var.monthly_budget_amount * 0.4  # EC2 usually 40% of total
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "Service"
    values = ["Amazon Elastic Compute Cloud - Compute"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_email_addresses = var.budget_notification_emails
  }

  tags = var.tags
}

# Budget for RDS
resource "aws_budgets_budget" "rds" {
  name         = "${var.resource_prefix}-rds-budget"
  budget_type  = "COST"
  limit_amount = var.monthly_budget_amount * 0.2  # RDS usually 20% of total
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  cost_filter {
    name   = "Service"
    values = ["Amazon Relational Database Service"]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 80
    threshold_type            = "PERCENTAGE"
    notification_type         = "ACTUAL"
    subscriber_email_addresses = var.budget_notification_emails
  }

  tags = var.tags
}

# ===========================================
# COST ANOMALY DETECTION
# ===========================================

resource "aws_ce_anomaly_monitor" "service" {
  count = var.enable_anomaly_detection ? 1 : 0

  name              = "${var.resource_prefix}-service-monitor"
  monitor_type      = "DIMENSIONAL"
  monitor_dimension = "SERVICE"

  tags = var.tags
}

resource "aws_ce_anomaly_monitor" "cost_category" {
  count = var.enable_anomaly_detection ? 1 : 0

  name         = "${var.resource_prefix}-environment-monitor"
  monitor_type = "CUSTOM"

  monitor_specification = jsonencode({
    And = null
    CostCategories = null
    Dimensions = null
    Not = null
    Or = null
    Tags = {
      Key          = "Environment"
      Values       = [var.environment]
      MatchOptions = null
    }
  })

  tags = var.tags
}

resource "aws_ce_anomaly_subscription" "main" {
  count = var.enable_anomaly_detection ? 1 : 0

  name      = "${var.resource_prefix}-anomaly-subscription"
  frequency = "IMMEDIATE"

  monitor_arn_list = [
    aws_ce_anomaly_monitor.service[0].arn,
    aws_ce_anomaly_monitor.cost_category[0].arn
  ]

  subscriber {
    type    = "EMAIL"
    address = var.finops_notification_email
  }

  dynamic "subscriber" {
    for_each = var.anomaly_sns_topic_arn != "" ? [1] : []
    content {
      type    = "SNS"
      address = var.anomaly_sns_topic_arn
    }
  }

  threshold_expression {
    dimension {
      key           = "ANOMALY_TOTAL_IMPACT_ABSOLUTE"
      match_options = ["GREATER_THAN_OR_EQUAL"]
      values        = [tostring(var.anomaly_threshold_amount)]
    }
  }

  tags = var.tags
}

# ===========================================
# SNS TOPIC FOR COST ALERTS
# ===========================================

resource "aws_sns_topic" "cost_alerts" {
  name = "${var.resource_prefix}-cost-alerts"

  tags = var.tags
}

resource "aws_sns_topic_subscription" "cost_alerts_email" {
  for_each = toset(var.budget_notification_emails)

  topic_arn = aws_sns_topic.cost_alerts.arn
  protocol  = "email"
  endpoint  = each.value
}

# ===========================================
# CLOUDWATCH ALARMS FOR COST METRICS
# ===========================================

resource "aws_cloudwatch_metric_alarm" "daily_spend" {
  alarm_name          = "${var.resource_prefix}-daily-spend-alarm"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "EstimatedCharges"
  namespace           = "AWS/Billing"
  period              = 86400  # 1 day
  statistic           = "Maximum"
  threshold           = var.monthly_budget_amount / 30 * 1.2  # 20% over daily average
  alarm_description   = "Daily spend exceeds expected amount"

  dimensions = {
    Currency = "USD"
  }

  alarm_actions = [aws_sns_topic.cost_alerts.arn]
  ok_actions    = [aws_sns_topic.cost_alerts.arn]

  tags = var.tags
}

# ===========================================
# LAMBDA FOR COST REPORTING
# ===========================================

data "archive_file" "cost_reporter" {
  type        = "zip"
  output_path = "${path.module}/cost_reporter.zip"

  source {
    content = <<-EOF
import boto3
import json
import os
from datetime import datetime, timedelta

def handler(event, context):
    ce = boto3.client('ce')
    sns = boto3.client('sns')

    end_date = datetime.now().strftime('%Y-%m-%d')
    start_date = (datetime.now() - timedelta(days=7)).strftime('%Y-%m-%d')

    # Get cost and usage
    response = ce.get_cost_and_usage(
        TimePeriod={'Start': start_date, 'End': end_date},
        Granularity='DAILY',
        Metrics=['UnblendedCost'],
        GroupBy=[{'Type': 'DIMENSION', 'Key': 'SERVICE'}]
    )

    # Calculate totals
    total_cost = 0
    service_costs = {}

    for result in response['ResultsByTime']:
        for group in result['Groups']:
            service = group['Keys'][0]
            cost = float(group['Metrics']['UnblendedCost']['Amount'])
            service_costs[service] = service_costs.get(service, 0) + cost
            total_cost += cost

    # Sort by cost
    sorted_services = sorted(service_costs.items(), key=lambda x: x[1], reverse=True)

    # Build report
    report = f"Weekly Cost Report ({start_date} to {end_date})\\n"
    report += f"Total Cost: ${total_cost:.2f}\\n\\n"
    report += "Top Services:\\n"

    for service, cost in sorted_services[:10]:
        report += f"  - {service}: ${cost:.2f}\\n"

    # Send report
    sns.publish(
        TopicArn=os.environ['SNS_TOPIC_ARN'],
        Subject=f"Weekly AWS Cost Report - {os.environ['ENVIRONMENT']}",
        Message=report
    )

    return {'statusCode': 200, 'body': 'Report sent'}
EOF
    filename = "index.py"
  }
}

resource "aws_lambda_function" "cost_reporter" {
  count = var.enable_cost_reporting ? 1 : 0

  filename         = data.archive_file.cost_reporter.output_path
  source_code_hash = data.archive_file.cost_reporter.output_base64sha256
  function_name    = "${var.resource_prefix}-cost-reporter"
  role            = aws_iam_role.cost_reporter[0].arn
  handler         = "index.handler"
  runtime         = "python3.11"
  timeout         = 60

  environment {
    variables = {
      SNS_TOPIC_ARN = aws_sns_topic.cost_alerts.arn
      ENVIRONMENT   = var.environment
    }
  }

  tags = var.tags
}

resource "aws_iam_role" "cost_reporter" {
  count = var.enable_cost_reporting ? 1 : 0

  name = "${var.resource_prefix}-cost-reporter-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "cost_reporter" {
  count = var.enable_cost_reporting ? 1 : 0

  name = "${var.resource_prefix}-cost-reporter-policy"
  role = aws_iam_role.cost_reporter[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ce:GetCostAndUsage",
          "ce:GetCostForecast"
        ]
        Resource = "*"
      },
      {
        Effect   = "Allow"
        Action   = "sns:Publish"
        Resource = aws_sns_topic.cost_alerts.arn
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}

# Schedule weekly cost report
resource "aws_cloudwatch_event_rule" "weekly_cost_report" {
  count = var.enable_cost_reporting ? 1 : 0

  name                = "${var.resource_prefix}-weekly-cost-report"
  description         = "Trigger weekly cost report"
  schedule_expression = "cron(0 9 ? * MON *)"  # Every Monday at 9 AM UTC

  tags = var.tags
}

resource "aws_cloudwatch_event_target" "weekly_cost_report" {
  count = var.enable_cost_reporting ? 1 : 0

  rule      = aws_cloudwatch_event_rule.weekly_cost_report[0].name
  target_id = "cost-reporter"
  arn       = aws_lambda_function.cost_reporter[0].arn
}

resource "aws_lambda_permission" "weekly_cost_report" {
  count = var.enable_cost_reporting ? 1 : 0

  statement_id  = "AllowEventBridge"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.cost_reporter[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.weekly_cost_report[0].arn
}

# ===========================================
# AUTO-SHUTDOWN LAMBDA (Non-Prod Only)
# ===========================================

data "archive_file" "auto_shutdown" {
  type        = "zip"
  output_path = "${path.module}/auto_shutdown.zip"

  source {
    content = <<-EOF
import boto3
import os

def handler(event, context):
    ec2 = boto3.client('ec2')
    rds = boto3.client('rds')

    action = event.get('action', 'stop')
    environment = os.environ['ENVIRONMENT']

    # EC2 Instances
    ec2_response = ec2.describe_instances(
        Filters=[
            {'Name': 'tag:AutoShutdown', 'Values': ['true']},
            {'Name': 'tag:Environment', 'Values': [environment]},
            {'Name': 'instance-state-name', 'Values': ['running' if action == 'stop' else 'stopped']}
        ]
    )

    instance_ids = [
        i['InstanceId']
        for r in ec2_response['Reservations']
        for i in r['Instances']
    ]

    if instance_ids:
        if action == 'stop':
            ec2.stop_instances(InstanceIds=instance_ids)
            print(f"Stopped {len(instance_ids)} EC2 instances")
        else:
            ec2.start_instances(InstanceIds=instance_ids)
            print(f"Started {len(instance_ids)} EC2 instances")

    # RDS Instances
    rds_response = rds.describe_db_instances()

    for db in rds_response['DBInstances']:
        tags = {t['Key']: t['Value'] for t in rds.list_tags_for_resource(
            ResourceName=db['DBInstanceArn'])['TagList']}

        if tags.get('AutoShutdown') == 'true' and tags.get('Environment') == environment:
            if action == 'stop' and db['DBInstanceStatus'] == 'available':
                rds.stop_db_instance(DBInstanceIdentifier=db['DBInstanceIdentifier'])
                print(f"Stopped RDS: {db['DBInstanceIdentifier']}")
            elif action == 'start' and db['DBInstanceStatus'] == 'stopped':
                rds.start_db_instance(DBInstanceIdentifier=db['DBInstanceIdentifier'])
                print(f"Started RDS: {db['DBInstanceIdentifier']}")

    return {'statusCode': 200, 'body': f'Action {action} completed'}
EOF
    filename = "index.py"
  }
}

resource "aws_lambda_function" "auto_shutdown" {
  count = var.enable_auto_shutdown ? 1 : 0

  filename         = data.archive_file.auto_shutdown.output_path
  source_code_hash = data.archive_file.auto_shutdown.output_base64sha256
  function_name    = "${var.resource_prefix}-auto-shutdown"
  role            = aws_iam_role.auto_shutdown[0].arn
  handler         = "index.handler"
  runtime         = "python3.11"
  timeout         = 300

  environment {
    variables = {
      ENVIRONMENT = var.environment
    }
  }

  tags = var.tags
}

resource "aws_iam_role" "auto_shutdown" {
  count = var.enable_auto_shutdown ? 1 : 0

  name = "${var.resource_prefix}-auto-shutdown-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "auto_shutdown" {
  count = var.enable_auto_shutdown ? 1 : 0

  name = "${var.resource_prefix}-auto-shutdown-policy"
  role = aws_iam_role.auto_shutdown[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ec2:DescribeInstances",
          "ec2:StopInstances",
          "ec2:StartInstances"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "rds:DescribeDBInstances",
          "rds:ListTagsForResource",
          "rds:StopDBInstance",
          "rds:StartDBInstance"
        ]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}

# Stop at 7 PM weekdays
resource "aws_cloudwatch_event_rule" "auto_stop" {
  count = var.enable_auto_shutdown ? 1 : 0

  name                = "${var.resource_prefix}-auto-stop"
  description         = "Stop dev resources at 7 PM"
  schedule_expression = "cron(0 19 ? * MON-FRI *)"

  tags = var.tags
}

resource "aws_cloudwatch_event_target" "auto_stop" {
  count = var.enable_auto_shutdown ? 1 : 0

  rule      = aws_cloudwatch_event_rule.auto_stop[0].name
  target_id = "auto-shutdown"
  arn       = aws_lambda_function.auto_shutdown[0].arn
  input     = jsonencode({ action = "stop" })
}

# Start at 7 AM weekdays
resource "aws_cloudwatch_event_rule" "auto_start" {
  count = var.enable_auto_shutdown ? 1 : 0

  name                = "${var.resource_prefix}-auto-start"
  description         = "Start dev resources at 7 AM"
  schedule_expression = "cron(0 7 ? * MON-FRI *)"

  tags = var.tags
}

resource "aws_cloudwatch_event_target" "auto_start" {
  count = var.enable_auto_shutdown ? 1 : 0

  rule      = aws_cloudwatch_event_rule.auto_start[0].name
  target_id = "auto-shutdown"
  arn       = aws_lambda_function.auto_shutdown[0].arn
  input     = jsonencode({ action = "start" })
}

resource "aws_lambda_permission" "auto_stop" {
  count = var.enable_auto_shutdown ? 1 : 0

  statement_id  = "AllowEventBridgeStop"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.auto_shutdown[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.auto_stop[0].arn
}

resource "aws_lambda_permission" "auto_start" {
  count = var.enable_auto_shutdown ? 1 : 0

  statement_id  = "AllowEventBridgeStart"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.auto_shutdown[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.auto_start[0].arn
}
