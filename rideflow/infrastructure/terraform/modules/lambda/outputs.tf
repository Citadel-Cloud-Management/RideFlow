# ===========================================
# RideFlow Lambda Module Outputs
# ===========================================

# ===========================================
# FUNCTION ARNS
# ===========================================

output "function_arns" {
  description = "Map of Lambda function ARNs"
  value = {
    for name, func in aws_lambda_function.functions : name => func.arn
  }
}

output "function_invoke_arns" {
  description = "Map of Lambda function invoke ARNs"
  value = {
    for name, func in aws_lambda_function.functions : name => func.invoke_arn
  }
}

output "function_qualified_arns" {
  description = "Map of Lambda function qualified ARNs"
  value = {
    for name, func in aws_lambda_function.functions : name => func.qualified_arn
  }
}

# ===========================================
# FUNCTION NAMES
# ===========================================

output "function_names" {
  description = "Map of Lambda function names"
  value = {
    for name, func in aws_lambda_function.functions : name => func.function_name
  }
}

# ===========================================
# FUNCTION VERSIONS
# ===========================================

output "function_versions" {
  description = "Map of Lambda function versions"
  value = {
    for name, func in aws_lambda_function.functions : name => func.version
  }
}

# ===========================================
# ALIASES
# ===========================================

output "alias_arns" {
  description = "Map of Lambda alias ARNs"
  value = {
    for name, alias in aws_lambda_alias.live : name => alias.arn
  }
}

output "alias_invoke_arns" {
  description = "Map of Lambda alias invoke ARNs"
  value = {
    for name, alias in aws_lambda_alias.live : name => alias.invoke_arn
  }
}

# ===========================================
# IAM ROLES
# ===========================================

output "role_arns" {
  description = "Map of Lambda IAM role ARNs"
  value = {
    for name, role in aws_iam_role.lambda : name => role.arn
  }
}

output "role_names" {
  description = "Map of Lambda IAM role names"
  value = {
    for name, role in aws_iam_role.lambda : name => role.name
  }
}

# ===========================================
# LOG GROUPS
# ===========================================

output "log_group_names" {
  description = "Map of CloudWatch log group names"
  value = {
    for name, log in aws_cloudwatch_log_group.lambda : name => log.name
  }
}

output "log_group_arns" {
  description = "Map of CloudWatch log group ARNs"
  value = {
    for name, log in aws_cloudwatch_log_group.lambda : name => log.arn
  }
}

# ===========================================
# EVENT SOURCE MAPPINGS
# ===========================================

output "sqs_event_source_uuids" {
  description = "Map of SQS event source mapping UUIDs"
  value = {
    for name, mapping in aws_lambda_event_source_mapping.sqs : name => mapping.uuid
  }
}

output "dynamodb_event_source_uuids" {
  description = "Map of DynamoDB event source mapping UUIDs"
  value = {
    for name, mapping in aws_lambda_event_source_mapping.dynamodb : name => mapping.uuid
  }
}

output "kinesis_event_source_uuids" {
  description = "Map of Kinesis event source mapping UUIDs"
  value = {
    for name, mapping in aws_lambda_event_source_mapping.kinesis : name => mapping.uuid
  }
}

# ===========================================
# SCHEDULED EVENTS
# ===========================================

output "scheduled_rule_arns" {
  description = "Map of EventBridge rule ARNs"
  value = {
    for name, rule in aws_cloudwatch_event_rule.lambda_schedule : name => rule.arn
  }
}

output "scheduled_rule_names" {
  description = "Map of EventBridge rule names"
  value = {
    for name, rule in aws_cloudwatch_event_rule.lambda_schedule : name => rule.name
  }
}

# ===========================================
# FULL FUNCTION DETAILS
# ===========================================

output "functions" {
  description = "Complete map of Lambda function details"
  value = {
    for name, func in aws_lambda_function.functions : name => {
      arn           = func.arn
      invoke_arn    = func.invoke_arn
      qualified_arn = func.qualified_arn
      function_name = func.function_name
      version       = func.version
      role_arn      = func.role
      log_group     = aws_cloudwatch_log_group.lambda[name].name
    }
  }
}
