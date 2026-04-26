# ===========================================
# EVENTBRIDGE SCHEDULED NIGHTLY BUILD TRIGGER
# Triggers CodePipeline at 9:00 PM UTC daily
# ===========================================

resource "aws_cloudwatch_event_rule" "nightly_build" {
  name                = "${var.resource_prefix}-nightly-build"
  description         = "Trigger CodePipeline at 9:00 PM UTC daily for nightly builds and ECR image push"
  schedule_expression = "cron(0 21 * * ? *)"
  is_enabled          = var.enable_nightly_builds

  tags = merge(var.tags, {
    Name        = "${var.resource_prefix}-nightly-build"
    Purpose     = "Nightly CI/CD trigger"
    Schedule    = "9:00 PM UTC daily"
  })
}

resource "aws_cloudwatch_event_target" "nightly_build_pipeline" {
  rule      = aws_cloudwatch_event_rule.nightly_build.name
  target_id = "TriggerCodePipeline"
  arn       = aws_codepipeline.main.arn
  role_arn  = aws_iam_role.eventbridge_pipeline.arn
}

# ===========================================
# IAM ROLE FOR EVENTBRIDGE TO TRIGGER CODEPIPELINE
# ===========================================

resource "aws_iam_role" "eventbridge_pipeline" {
  name = "${var.resource_prefix}-eventbridge-pipeline-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "events.amazonaws.com"
        }
      }
    ]
  })

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-eventbridge-pipeline-role"
  })
}

resource "aws_iam_role_policy" "eventbridge_pipeline" {
  name = "${var.resource_prefix}-eventbridge-pipeline-policy"
  role = aws_iam_role.eventbridge_pipeline.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "codepipeline:StartPipelineExecution"
        Resource = aws_codepipeline.main.arn
      }
    ]
  })
}

# ===========================================
# CLOUDWATCH ALARM FOR NIGHTLY BUILD FAILURES
# ===========================================

resource "aws_cloudwatch_metric_alarm" "nightly_build_failure" {
  alarm_name          = "${var.resource_prefix}-nightly-build-failure"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "FailedPipelineExecutionCount"
  namespace           = "AWS/CodePipeline"
  period              = 86400  # 24 hours
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "Alert when nightly build pipeline fails"
  treat_missing_data  = "notBreaching"

  dimensions = {
    PipelineName = aws_codepipeline.main.name
  }

  alarm_actions = [aws_sns_topic.pipeline_notifications.arn]
  ok_actions    = [aws_sns_topic.pipeline_notifications.arn]

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-nightly-build-failure-alarm"
  })
}
