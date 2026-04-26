# ===============================================================================
# CLOUDWATCH MONITORING MODULE - Variables
# ===============================================================================

# -------------------------------------------------------------------------------
# GENERAL CONFIGURATION
# -------------------------------------------------------------------------------

variable "name_prefix" {
  description = "Prefix for naming resources"
  type        = string
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# -------------------------------------------------------------------------------
# ALARM ACTIONS
# -------------------------------------------------------------------------------

variable "alarm_actions" {
  description = "List of ARNs to notify when alarm triggers"
  type        = list(string)
  default     = []
}

variable "ok_actions" {
  description = "List of ARNs to notify when alarm returns to OK"
  type        = list(string)
  default     = []
}

# -------------------------------------------------------------------------------
# LOG GROUPS
# -------------------------------------------------------------------------------

variable "log_groups" {
  description = "Map of log groups to create"
  type = map(object({
    name            = string
    retention_days  = optional(number)
    kms_key_id      = optional(string)
    skip_destroy    = optional(bool, false)
    log_group_class = optional(string, "STANDARD")
  }))
  default = {}
}

variable "default_log_retention_days" {
  description = "Default retention period for log groups"
  type        = number
  default     = 30
}

variable "default_kms_key_id" {
  description = "Default KMS key ID for log group encryption"
  type        = string
  default     = null
}

# -------------------------------------------------------------------------------
# METRIC FILTERS
# -------------------------------------------------------------------------------

variable "metric_filters" {
  description = "Map of log metric filters"
  type = map(object({
    pattern        = string
    log_group_name = string
    metric_name    = string
    namespace      = string
    metric_value   = optional(string, "1")
    default_value  = optional(string)
    unit           = optional(string)
    dimensions     = optional(map(string))
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# EKS CLUSTER MONITORING
# -------------------------------------------------------------------------------

variable "eks_clusters" {
  description = "Map of EKS clusters to monitor"
  type = map(object({
    cluster_name               = string
    cpu_threshold              = optional(number, 80)
    cpu_evaluation_periods     = optional(number, 3)
    cpu_period                 = optional(number, 300)
    memory_threshold           = optional(number, 80)
    memory_evaluation_periods  = optional(number, 3)
    memory_period              = optional(number, 300)
    restart_threshold          = optional(number, 5)
    restart_evaluation_periods = optional(number, 2)
    restart_period             = optional(number, 300)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# RDS CLUSTER MONITORING
# -------------------------------------------------------------------------------

variable "rds_clusters" {
  description = "Map of RDS clusters to monitor"
  type = map(object({
    cluster_identifier           = string
    cpu_threshold                = optional(number, 80)
    cpu_evaluation_periods       = optional(number, 3)
    cpu_period                   = optional(number, 300)
    conn_threshold               = optional(number, 100)
    conn_evaluation_periods      = optional(number, 3)
    conn_period                  = optional(number, 300)
    memory_threshold             = optional(number, 256000000)
    memory_evaluation_periods    = optional(number, 3)
    memory_period                = optional(number, 300)
    read_latency_threshold       = optional(number, 0.02)
    latency_evaluation_periods   = optional(number, 3)
    latency_period               = optional(number, 300)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# ELASTICACHE CLUSTER MONITORING
# -------------------------------------------------------------------------------

variable "elasticache_clusters" {
  description = "Map of ElastiCache clusters to monitor"
  type = map(object({
    cluster_id                   = string
    cpu_threshold                = optional(number, 75)
    cpu_evaluation_periods       = optional(number, 2)
    cpu_period                   = optional(number, 300)
    memory_threshold             = optional(number, 80)
    memory_evaluation_periods    = optional(number, 2)
    memory_period                = optional(number, 300)
    eviction_threshold           = optional(number, 100)
    eviction_evaluation_periods  = optional(number, 2)
    eviction_period              = optional(number, 300)
    conn_threshold               = optional(number, 1000)
    conn_evaluation_periods      = optional(number, 2)
    conn_period                  = optional(number, 300)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# OPENSEARCH DOMAIN MONITORING
# -------------------------------------------------------------------------------

variable "opensearch_domains" {
  description = "Map of OpenSearch domains to monitor"
  type = map(object({
    domain_name                = string
    cpu_threshold              = optional(number, 80)
    cpu_evaluation_periods     = optional(number, 3)
    cpu_period                 = optional(number, 300)
    jvm_threshold              = optional(number, 80)
    jvm_evaluation_periods     = optional(number, 3)
    jvm_period                 = optional(number, 300)
    storage_threshold          = optional(number, 20000)
    storage_evaluation_periods = optional(number, 1)
    storage_period             = optional(number, 300)
    status_evaluation_periods  = optional(number, 1)
    status_period              = optional(number, 60)
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# CUSTOM ALARMS
# -------------------------------------------------------------------------------

variable "custom_alarms" {
  description = "Map of custom CloudWatch alarms"
  type = map(object({
    comparison_operator = string
    evaluation_periods  = number
    metric_name         = string
    namespace           = string
    period              = number
    threshold           = number
    statistic           = optional(string, "Average")
    description         = optional(string)
    dimensions          = optional(map(string), {})
    alarm_actions       = optional(list(string))
    ok_actions          = optional(list(string))
    treat_missing_data  = optional(string, "missing")
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# COMPOSITE ALARMS
# -------------------------------------------------------------------------------

variable "composite_alarms" {
  description = "Map of composite alarms"
  type = map(object({
    alarm_rule    = string
    description   = optional(string)
    alarm_actions = optional(list(string))
    ok_actions    = optional(list(string))
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# DASHBOARDS
# -------------------------------------------------------------------------------

variable "dashboards" {
  description = "Map of custom dashboards (key = name suffix, value = dashboard body JSON)"
  type        = map(string)
  default     = {}
}

variable "create_default_dashboards" {
  description = "Create default dashboards for EKS, RDS, ElastiCache, and OpenSearch"
  type        = bool
  default     = true
}

variable "create_api_dashboard" {
  description = "Create API Gateway overview dashboard"
  type        = bool
  default     = false
}

variable "api_gateway_names" {
  description = "List of API Gateway names for API dashboard"
  type        = list(string)
  default     = []
}

# -------------------------------------------------------------------------------
# SUBSCRIPTION FILTERS
# -------------------------------------------------------------------------------

variable "subscription_filters" {
  description = "Map of log subscription filters"
  type = map(object({
    log_group_name  = string
    filter_pattern  = string
    destination_arn = string
    role_arn        = optional(string)
    distribution    = optional(string, "ByLogStream")
  }))
  default = {}
}

# -------------------------------------------------------------------------------
# INSIGHTS QUERIES
# -------------------------------------------------------------------------------

variable "insight_queries" {
  description = "Map of CloudWatch Insights query definitions"
  type = map(object({
    log_group_names = list(string)
    query_string    = string
  }))
  default = {}
}
