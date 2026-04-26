# ===========================================
# RideFlow SSM Module Outputs
# ===========================================

# ===========================================
# PARAMETER PREFIX
# ===========================================

output "parameter_prefix" {
  description = "Base prefix for all SSM parameters"
  value       = local.parameter_prefix
}

# ===========================================
# APPLICATION PARAMETERS
# ===========================================

output "app_name_parameter" {
  description = "SSM parameter name for app name"
  value       = aws_ssm_parameter.app_name.name
}

output "app_version_parameter" {
  description = "SSM parameter name for app version"
  value       = aws_ssm_parameter.app_version.name
}

output "log_level_parameter" {
  description = "SSM parameter name for log level"
  value       = aws_ssm_parameter.log_level.name
}

output "feature_flags_parameter" {
  description = "SSM parameter name for feature flags"
  value       = aws_ssm_parameter.feature_flags.name
}

# ===========================================
# DATABASE PARAMETERS
# ===========================================

output "database_parameters" {
  description = "Map of database configuration parameter names"
  value = {
    host            = aws_ssm_parameter.database_host.name
    port            = aws_ssm_parameter.database_port.name
    name            = aws_ssm_parameter.database_name.name
    max_connections = aws_ssm_parameter.database_max_connections.name
    ssl_mode        = aws_ssm_parameter.database_ssl_mode.name
  }
}

# ===========================================
# CACHE PARAMETERS
# ===========================================

output "cache_parameters" {
  description = "Map of Redis cache configuration parameter names"
  value = {
    host         = aws_ssm_parameter.redis_host.name
    port         = aws_ssm_parameter.redis_port.name
    default_ttl  = aws_ssm_parameter.redis_ttl.name
    cluster_mode = aws_ssm_parameter.redis_cluster_mode.name
  }
}

# ===========================================
# API PARAMETERS
# ===========================================

output "api_parameters" {
  description = "Map of API configuration parameter names"
  value = {
    rate_limit   = aws_ssm_parameter.api_rate_limit.name
    timeout      = aws_ssm_parameter.api_timeout.name
    cors_origins = aws_ssm_parameter.api_cors_origins.name
    base_url     = aws_ssm_parameter.api_base_url.name
  }
}

# ===========================================
# SERVICE ENDPOINT PARAMETERS
# ===========================================

output "service_endpoint_parameters" {
  description = "Map of service endpoint parameter names"
  value = {
    for name, param in aws_ssm_parameter.service_endpoints : name => param.name
  }
}

# ===========================================
# RIDE CONFIGURATION PARAMETERS
# ===========================================

output "ride_parameters" {
  description = "Map of ride configuration parameter names"
  value = {
    matching_radius     = aws_ssm_parameter.ride_matching_radius.name
    max_wait_time       = aws_ssm_parameter.ride_max_wait_time.name
    cancellation_fee    = aws_ssm_parameter.ride_cancellation_fee.name
    surge_multiplier_max = aws_ssm_parameter.ride_surge_multiplier_max.name
  }
}

# ===========================================
# PAYMENT CONFIGURATION PARAMETERS
# ===========================================

output "payment_parameters" {
  description = "Map of payment configuration parameter names"
  value = {
    currency       = aws_ssm_parameter.payment_currency.name
    min_amount     = aws_ssm_parameter.payment_min_amount.name
    max_amount     = aws_ssm_parameter.payment_max_amount.name
    retry_attempts = aws_ssm_parameter.payment_retry_attempts.name
  }
}

# ===========================================
# AWS RESOURCE PARAMETERS
# ===========================================

output "sqs_queue_parameters" {
  description = "Map of SQS queue parameter names"
  value = {
    for name, param in aws_ssm_parameter.sqs_queues : name => param.name
  }
}

output "sns_topic_parameters" {
  description = "Map of SNS topic parameter names"
  value = {
    for name, param in aws_ssm_parameter.sns_topics : name => param.name
  }
}

output "s3_bucket_parameters" {
  description = "Map of S3 bucket parameter names"
  value = {
    for name, param in aws_ssm_parameter.s3_buckets : name => param.name
  }
}

# ===========================================
# IAM POLICIES
# ===========================================

output "ssm_read_policy_arn" {
  description = "ARN of the IAM policy for reading SSM parameters"
  value       = aws_iam_policy.ssm_read.arn
}

output "ssm_write_policy_arn" {
  description = "ARN of the IAM policy for writing SSM parameters"
  value       = aws_iam_policy.ssm_write.arn
}

# ===========================================
# PARAMETER PATH FOR BULK ACCESS
# ===========================================

output "parameter_paths" {
  description = "Parameter paths for GetParametersByPath API calls"
  value = {
    all        = "${local.parameter_prefix}/"
    app        = "${local.parameter_prefix}/app/"
    database   = "${local.parameter_prefix}/database/"
    cache      = "${local.parameter_prefix}/cache/"
    api        = "${local.parameter_prefix}/api/"
    services   = "${local.parameter_prefix}/services/"
    ride       = "${local.parameter_prefix}/ride/"
    payment    = "${local.parameter_prefix}/payment/"
    queues     = "${local.parameter_prefix}/queues/"
    topics     = "${local.parameter_prefix}/topics/"
    buckets    = "${local.parameter_prefix}/buckets/"
  }
}
