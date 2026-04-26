# ===========================================
# RideFlow Lambda Module
# AWS Lambda Functions with Best Practices
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "lambda"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# LAMBDA FUNCTIONS
# ===========================================

resource "aws_lambda_function" "functions" {
  for_each = var.functions

  function_name = "${var.resource_prefix}-${each.key}"
  description   = each.value.description
  role          = each.value.role_arn != "" ? each.value.role_arn : aws_iam_role.lambda[each.key].arn

  # Deployment package
  package_type  = each.value.package_type
  image_uri     = each.value.package_type == "Image" ? each.value.image_uri : null
  filename      = each.value.package_type == "Zip" && each.value.filename != "" ? each.value.filename : null
  s3_bucket     = each.value.package_type == "Zip" && each.value.s3_bucket != "" ? each.value.s3_bucket : null
  s3_key        = each.value.package_type == "Zip" && each.value.s3_key != "" ? each.value.s3_key : null
  s3_object_version = each.value.s3_object_version

  handler = each.value.package_type == "Zip" ? each.value.handler : null
  runtime = each.value.package_type == "Zip" ? each.value.runtime : null

  # Performance settings
  timeout     = each.value.timeout
  memory_size = each.value.memory_size

  # Architecture
  architectures = [each.value.architecture]

  # Environment variables
  dynamic "environment" {
    for_each = length(each.value.environment_variables) > 0 ? [1] : []
    content {
      variables = merge(each.value.environment_variables, {
        ENVIRONMENT = var.environment
        LOG_LEVEL   = var.environment == "prod" ? "INFO" : "DEBUG"
      })
    }
  }

  # VPC configuration
  dynamic "vpc_config" {
    for_each = length(each.value.subnet_ids) > 0 ? [1] : []
    content {
      subnet_ids         = each.value.subnet_ids
      security_group_ids = each.value.security_group_ids
    }
  }

  # Dead letter queue
  dynamic "dead_letter_config" {
    for_each = each.value.dead_letter_arn != "" ? [1] : []
    content {
      target_arn = each.value.dead_letter_arn
    }
  }

  # Tracing
  tracing_config {
    mode = each.value.tracing_mode
  }

  # Reserved concurrency
  reserved_concurrent_executions = each.value.reserved_concurrency

  # Ephemeral storage
  ephemeral_storage {
    size = each.value.ephemeral_storage_size
  }

  # File system (EFS)
  dynamic "file_system_config" {
    for_each = each.value.efs_access_point_arn != "" ? [1] : []
    content {
      arn              = each.value.efs_access_point_arn
      local_mount_path = each.value.efs_mount_path
    }
  }

  # Layers
  layers = each.value.layers

  tags = merge(local.default_tags, {
    Name     = "${var.resource_prefix}-${each.key}"
    Function = each.key
  })

  depends_on = [
    aws_cloudwatch_log_group.lambda
  ]

  lifecycle {
    ignore_changes = [
      filename,
      s3_object_version,
      image_uri
    ]
  }
}

# ===========================================
# CLOUDWATCH LOG GROUPS
# ===========================================

resource "aws_cloudwatch_log_group" "lambda" {
  for_each = var.functions

  name              = "/aws/lambda/${var.resource_prefix}-${each.key}"
  retention_in_days = each.value.log_retention_days

  tags = merge(local.default_tags, {
    Name     = "${var.resource_prefix}-${each.key}-logs"
    Function = each.key
  })
}

# ===========================================
# IAM ROLES
# ===========================================

resource "aws_iam_role" "lambda" {
  for_each = { for k, v in var.functions : k => v if v.role_arn == "" }

  name = "${var.resource_prefix}-${each.key}-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
      Action = "sts:AssumeRole"
    }]
  })

  tags = merge(local.default_tags, {
    Name     = "${var.resource_prefix}-${each.key}-role"
    Function = each.key
  })
}

# Basic execution policy
resource "aws_iam_role_policy_attachment" "lambda_basic" {
  for_each = { for k, v in var.functions : k => v if v.role_arn == "" }

  role       = aws_iam_role.lambda[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# VPC execution policy
resource "aws_iam_role_policy_attachment" "lambda_vpc" {
  for_each = { for k, v in var.functions : k => v if v.role_arn == "" && length(v.subnet_ids) > 0 }

  role       = aws_iam_role.lambda[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}

# X-Ray tracing policy
resource "aws_iam_role_policy_attachment" "lambda_xray" {
  for_each = { for k, v in var.functions : k => v if v.role_arn == "" && v.tracing_mode == "Active" }

  role       = aws_iam_role.lambda[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess"
}

# Custom policy for each function
resource "aws_iam_role_policy" "lambda_custom" {
  for_each = { for k, v in var.functions : k => v if v.role_arn == "" && v.custom_policy != "" }

  name   = "${var.resource_prefix}-${each.key}-custom-policy"
  role   = aws_iam_role.lambda[each.key].id
  policy = each.value.custom_policy
}

# ===========================================
# LAMBDA ALIASES
# ===========================================

resource "aws_lambda_alias" "live" {
  for_each = { for k, v in var.functions : k => v if v.create_alias }

  name             = "live"
  description      = "Live alias for ${each.key}"
  function_name    = aws_lambda_function.functions[each.key].function_name
  function_version = aws_lambda_function.functions[each.key].version
}

# ===========================================
# PROVISIONED CONCURRENCY
# ===========================================

resource "aws_lambda_provisioned_concurrency_config" "main" {
  for_each = { for k, v in var.functions : k => v if v.provisioned_concurrency > 0 }

  function_name                     = aws_lambda_function.functions[each.key].function_name
  provisioned_concurrent_executions = each.value.provisioned_concurrency
  qualifier                         = aws_lambda_function.functions[each.key].version
}

# ===========================================
# EVENT SOURCE MAPPINGS
# ===========================================

# SQS Event Source
resource "aws_lambda_event_source_mapping" "sqs" {
  for_each = var.sqs_event_sources

  event_source_arn = each.value.queue_arn
  function_name    = aws_lambda_function.functions[each.value.function_key].arn
  enabled          = each.value.enabled
  batch_size       = each.value.batch_size

  maximum_batching_window_in_seconds = each.value.batch_window_seconds

  dynamic "scaling_config" {
    for_each = each.value.max_concurrency > 0 ? [1] : []
    content {
      maximum_concurrency = each.value.max_concurrency
    }
  }

  function_response_types = each.value.report_batch_failures ? ["ReportBatchItemFailures"] : []
}

# DynamoDB Stream Event Source
resource "aws_lambda_event_source_mapping" "dynamodb" {
  for_each = var.dynamodb_event_sources

  event_source_arn  = each.value.stream_arn
  function_name     = aws_lambda_function.functions[each.value.function_key].arn
  enabled           = each.value.enabled
  batch_size        = each.value.batch_size
  starting_position = each.value.starting_position

  maximum_batching_window_in_seconds = each.value.batch_window_seconds
  maximum_retry_attempts             = each.value.retry_attempts
  bisect_batch_on_function_error     = each.value.bisect_on_error
  parallelization_factor             = each.value.parallelization_factor

  dynamic "filter_criteria" {
    for_each = each.value.filter_pattern != "" ? [1] : []
    content {
      filter {
        pattern = each.value.filter_pattern
      }
    }
  }
}

# Kinesis Event Source
resource "aws_lambda_event_source_mapping" "kinesis" {
  for_each = var.kinesis_event_sources

  event_source_arn  = each.value.stream_arn
  function_name     = aws_lambda_function.functions[each.value.function_key].arn
  enabled           = each.value.enabled
  batch_size        = each.value.batch_size
  starting_position = each.value.starting_position

  maximum_batching_window_in_seconds = each.value.batch_window_seconds
  maximum_retry_attempts             = each.value.retry_attempts
  bisect_batch_on_function_error     = each.value.bisect_on_error
  parallelization_factor             = each.value.parallelization_factor
}

# ===========================================
# EVENTBRIDGE RULES
# ===========================================

resource "aws_cloudwatch_event_rule" "lambda_schedule" {
  for_each = var.scheduled_events

  name                = "${var.resource_prefix}-${each.key}"
  description         = each.value.description
  schedule_expression = each.value.schedule_expression
  is_enabled          = each.value.enabled

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-${each.key}"
  })
}

resource "aws_cloudwatch_event_target" "lambda_schedule" {
  for_each = var.scheduled_events

  rule      = aws_cloudwatch_event_rule.lambda_schedule[each.key].name
  target_id = "lambda-${each.key}"
  arn       = aws_lambda_function.functions[each.value.function_key].arn
  input     = each.value.input_json
}

resource "aws_lambda_permission" "eventbridge" {
  for_each = var.scheduled_events

  statement_id  = "AllowEventBridge-${each.key}"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.functions[each.value.function_key].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.lambda_schedule[each.key].arn
}

# ===========================================
# CLOUDWATCH ALARMS
# ===========================================

resource "aws_cloudwatch_metric_alarm" "lambda_errors" {
  for_each = { for k, v in var.functions : k => v if v.alarm_threshold_errors > 0 }

  alarm_name          = "${var.resource_prefix}-${each.key}-errors"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = 300
  statistic           = "Sum"
  threshold           = each.value.alarm_threshold_errors
  alarm_description   = "Lambda function ${each.key} error count exceeded threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    FunctionName = aws_lambda_function.functions[each.key].function_name
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "lambda_throttles" {
  for_each = { for k, v in var.functions : k => v if v.alarm_threshold_throttles > 0 }

  alarm_name          = "${var.resource_prefix}-${each.key}-throttles"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "Throttles"
  namespace           = "AWS/Lambda"
  period              = 300
  statistic           = "Sum"
  threshold           = each.value.alarm_threshold_throttles
  alarm_description   = "Lambda function ${each.key} throttle count exceeded threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    FunctionName = aws_lambda_function.functions[each.key].function_name
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}
