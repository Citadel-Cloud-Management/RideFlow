# ===============================================================================
# CLOUDWATCH MONITORING MODULE - Outputs
# ===============================================================================

# -------------------------------------------------------------------------------
# LOG GROUPS
# -------------------------------------------------------------------------------

output "log_group_arns" {
  description = "ARNs of created log groups"
  value = {
    for k, v in aws_cloudwatch_log_group.logs : k => v.arn
  }
}

output "log_group_names" {
  description = "Names of created log groups"
  value = {
    for k, v in aws_cloudwatch_log_group.logs : k => v.name
  }
}

# -------------------------------------------------------------------------------
# METRIC FILTERS
# -------------------------------------------------------------------------------

output "metric_filter_ids" {
  description = "IDs of created metric filters"
  value = {
    for k, v in aws_cloudwatch_log_metric_filter.filters : k => v.id
  }
}

# -------------------------------------------------------------------------------
# EKS ALARMS
# -------------------------------------------------------------------------------

output "eks_cpu_alarm_arns" {
  description = "ARNs of EKS CPU alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.eks_cpu : k => v.arn
  }
}

output "eks_memory_alarm_arns" {
  description = "ARNs of EKS memory alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.eks_memory : k => v.arn
  }
}

output "eks_pod_restart_alarm_arns" {
  description = "ARNs of EKS pod restart alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.eks_pod_restart : k => v.arn
  }
}

# -------------------------------------------------------------------------------
# RDS ALARMS
# -------------------------------------------------------------------------------

output "rds_cpu_alarm_arns" {
  description = "ARNs of RDS CPU alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.rds_cpu : k => v.arn
  }
}

output "rds_connections_alarm_arns" {
  description = "ARNs of RDS connections alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.rds_connections : k => v.arn
  }
}

output "rds_memory_alarm_arns" {
  description = "ARNs of RDS freeable memory alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.rds_freeable_memory : k => v.arn
  }
}

output "rds_latency_alarm_arns" {
  description = "ARNs of RDS read latency alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.rds_read_latency : k => v.arn
  }
}

# -------------------------------------------------------------------------------
# ELASTICACHE ALARMS
# -------------------------------------------------------------------------------

output "elasticache_cpu_alarm_arns" {
  description = "ARNs of ElastiCache CPU alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.elasticache_cpu : k => v.arn
  }
}

output "elasticache_memory_alarm_arns" {
  description = "ARNs of ElastiCache memory alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.elasticache_memory : k => v.arn
  }
}

output "elasticache_evictions_alarm_arns" {
  description = "ARNs of ElastiCache evictions alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.elasticache_evictions : k => v.arn
  }
}

output "elasticache_connections_alarm_arns" {
  description = "ARNs of ElastiCache connections alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.elasticache_connections : k => v.arn
  }
}

# -------------------------------------------------------------------------------
# OPENSEARCH ALARMS
# -------------------------------------------------------------------------------

output "opensearch_cpu_alarm_arns" {
  description = "ARNs of OpenSearch CPU alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.opensearch_cpu : k => v.arn
  }
}

output "opensearch_jvm_memory_alarm_arns" {
  description = "ARNs of OpenSearch JVM memory alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.opensearch_jvm_memory : k => v.arn
  }
}

output "opensearch_storage_alarm_arns" {
  description = "ARNs of OpenSearch storage alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.opensearch_storage : k => v.arn
  }
}

output "opensearch_cluster_red_alarm_arns" {
  description = "ARNs of OpenSearch cluster red status alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.opensearch_cluster_status_red : k => v.arn
  }
}

output "opensearch_cluster_yellow_alarm_arns" {
  description = "ARNs of OpenSearch cluster yellow status alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.opensearch_cluster_status_yellow : k => v.arn
  }
}

# -------------------------------------------------------------------------------
# CUSTOM ALARMS
# -------------------------------------------------------------------------------

output "custom_alarm_arns" {
  description = "ARNs of custom alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.custom : k => v.arn
  }
}

# -------------------------------------------------------------------------------
# COMPOSITE ALARMS
# -------------------------------------------------------------------------------

output "composite_alarm_arns" {
  description = "ARNs of composite alarms"
  value = {
    for k, v in aws_cloudwatch_composite_alarm.composite : k => v.arn
  }
}

# -------------------------------------------------------------------------------
# DASHBOARDS
# -------------------------------------------------------------------------------

output "dashboard_arns" {
  description = "ARNs of custom dashboards"
  value = {
    for k, v in aws_cloudwatch_dashboard.main : k => v.dashboard_arn
  }
}

output "eks_dashboard_arn" {
  description = "ARN of EKS dashboard"
  value       = length(aws_cloudwatch_dashboard.eks) > 0 ? aws_cloudwatch_dashboard.eks[0].dashboard_arn : null
}

output "rds_dashboard_arn" {
  description = "ARN of RDS dashboard"
  value       = length(aws_cloudwatch_dashboard.rds) > 0 ? aws_cloudwatch_dashboard.rds[0].dashboard_arn : null
}

output "elasticache_dashboard_arn" {
  description = "ARN of ElastiCache dashboard"
  value       = length(aws_cloudwatch_dashboard.elasticache) > 0 ? aws_cloudwatch_dashboard.elasticache[0].dashboard_arn : null
}

output "opensearch_dashboard_arn" {
  description = "ARN of OpenSearch dashboard"
  value       = length(aws_cloudwatch_dashboard.opensearch) > 0 ? aws_cloudwatch_dashboard.opensearch[0].dashboard_arn : null
}

output "api_overview_dashboard_arn" {
  description = "ARN of API overview dashboard"
  value       = length(aws_cloudwatch_dashboard.api_overview) > 0 ? aws_cloudwatch_dashboard.api_overview[0].dashboard_arn : null
}

# -------------------------------------------------------------------------------
# SUBSCRIPTION FILTERS
# -------------------------------------------------------------------------------

output "subscription_filter_ids" {
  description = "IDs of log subscription filters"
  value = {
    for k, v in aws_cloudwatch_log_subscription_filter.filters : k => v.id
  }
}

# -------------------------------------------------------------------------------
# INSIGHTS QUERIES
# -------------------------------------------------------------------------------

output "insight_query_ids" {
  description = "IDs of CloudWatch Insights query definitions"
  value = {
    for k, v in aws_cloudwatch_query_definition.queries : k => v.query_definition_id
  }
}

# -------------------------------------------------------------------------------
# ALL ALARMS SUMMARY
# -------------------------------------------------------------------------------

output "all_alarm_arns" {
  description = "All alarm ARNs organized by service"
  value = {
    eks = merge(
      { for k, v in aws_cloudwatch_metric_alarm.eks_cpu : "cpu-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.eks_memory : "memory-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.eks_pod_restart : "restart-${k}" => v.arn }
    )
    rds = merge(
      { for k, v in aws_cloudwatch_metric_alarm.rds_cpu : "cpu-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.rds_connections : "connections-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.rds_freeable_memory : "memory-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.rds_read_latency : "latency-${k}" => v.arn }
    )
    elasticache = merge(
      { for k, v in aws_cloudwatch_metric_alarm.elasticache_cpu : "cpu-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.elasticache_memory : "memory-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.elasticache_evictions : "evictions-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.elasticache_connections : "connections-${k}" => v.arn }
    )
    opensearch = merge(
      { for k, v in aws_cloudwatch_metric_alarm.opensearch_cpu : "cpu-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.opensearch_jvm_memory : "jvm-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.opensearch_storage : "storage-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.opensearch_cluster_status_red : "red-${k}" => v.arn },
      { for k, v in aws_cloudwatch_metric_alarm.opensearch_cluster_status_yellow : "yellow-${k}" => v.arn }
    )
    custom    = { for k, v in aws_cloudwatch_metric_alarm.custom : k => v.arn }
    composite = { for k, v in aws_cloudwatch_composite_alarm.composite : k => v.arn }
  }
}

output "alarm_count" {
  description = "Total number of alarms created"
  value = (
    length(aws_cloudwatch_metric_alarm.eks_cpu) +
    length(aws_cloudwatch_metric_alarm.eks_memory) +
    length(aws_cloudwatch_metric_alarm.eks_pod_restart) +
    length(aws_cloudwatch_metric_alarm.rds_cpu) +
    length(aws_cloudwatch_metric_alarm.rds_connections) +
    length(aws_cloudwatch_metric_alarm.rds_freeable_memory) +
    length(aws_cloudwatch_metric_alarm.rds_read_latency) +
    length(aws_cloudwatch_metric_alarm.elasticache_cpu) +
    length(aws_cloudwatch_metric_alarm.elasticache_memory) +
    length(aws_cloudwatch_metric_alarm.elasticache_evictions) +
    length(aws_cloudwatch_metric_alarm.elasticache_connections) +
    length(aws_cloudwatch_metric_alarm.opensearch_cpu) +
    length(aws_cloudwatch_metric_alarm.opensearch_jvm_memory) +
    length(aws_cloudwatch_metric_alarm.opensearch_storage) +
    length(aws_cloudwatch_metric_alarm.opensearch_cluster_status_red) +
    length(aws_cloudwatch_metric_alarm.opensearch_cluster_status_yellow) +
    length(aws_cloudwatch_metric_alarm.custom) +
    length(aws_cloudwatch_composite_alarm.composite)
  )
}
