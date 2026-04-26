# ===========================================
# RideFlow Lambda Module Variables
# ===========================================

variable "resource_prefix" {
  description = "Prefix for resource naming"
  type        = string
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# ===========================================
# LAMBDA FUNCTIONS
# ===========================================

variable "functions" {
  description = "Map of Lambda function configurations"
  type = map(object({
    description             = string
    role_arn                = string
    package_type            = string
    image_uri               = string
    filename                = string
    s3_bucket               = string
    s3_key                  = string
    s3_object_version       = string
    handler                 = string
    runtime                 = string
    timeout                 = number
    memory_size             = number
    architecture            = string
    environment_variables   = map(string)
    subnet_ids              = list(string)
    security_group_ids      = list(string)
    dead_letter_arn         = string
    tracing_mode            = string
    reserved_concurrency    = number
    provisioned_concurrency = number
    ephemeral_storage_size  = number
    efs_access_point_arn    = string
    efs_mount_path          = string
    layers                  = list(string)
    log_retention_days      = number
    create_alias            = bool
    custom_policy           = string
    alarm_threshold_errors    = number
    alarm_threshold_throttles = number
  }))
  default = {}
}

# ===========================================
# EVENT SOURCE MAPPINGS
# ===========================================

variable "sqs_event_sources" {
  description = "Map of SQS event source configurations"
  type = map(object({
    function_key            = string
    queue_arn               = string
    enabled                 = bool
    batch_size              = number
    batch_window_seconds    = number
    max_concurrency         = number
    report_batch_failures   = bool
  }))
  default = {}
}

variable "dynamodb_event_sources" {
  description = "Map of DynamoDB stream event source configurations"
  type = map(object({
    function_key            = string
    stream_arn              = string
    enabled                 = bool
    batch_size              = number
    batch_window_seconds    = number
    starting_position       = string
    retry_attempts          = number
    bisect_on_error         = bool
    parallelization_factor  = number
    filter_pattern          = string
  }))
  default = {}
}

variable "kinesis_event_sources" {
  description = "Map of Kinesis stream event source configurations"
  type = map(object({
    function_key            = string
    stream_arn              = string
    enabled                 = bool
    batch_size              = number
    batch_window_seconds    = number
    starting_position       = string
    retry_attempts          = number
    bisect_on_error         = bool
    parallelization_factor  = number
  }))
  default = {}
}

# ===========================================
# SCHEDULED EVENTS
# ===========================================

variable "scheduled_events" {
  description = "Map of scheduled event configurations"
  type = map(object({
    function_key        = string
    description         = string
    schedule_expression = string
    enabled             = bool
    input_json          = string
  }))
  default = {}
}

# ===========================================
# MONITORING
# ===========================================

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for CloudWatch alarm notifications"
  type        = string
  default     = ""
}
