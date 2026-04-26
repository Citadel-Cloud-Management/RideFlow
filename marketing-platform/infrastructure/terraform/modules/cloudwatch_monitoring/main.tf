# ===============================================================================
# CLOUDWATCH MONITORING MODULE - Amazon CloudWatch
# Marketing SaaS Platform - AWS Native Only
# ===============================================================================

# -------------------------------------------------------------------------------
# DATA SOURCES
# -------------------------------------------------------------------------------

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  default_tags = {
    Module    = "cloudwatch_monitoring"
    Service   = "monitoring"
    ManagedBy = "terraform"
  }

  tags = merge(local.default_tags, var.tags)

  account_id = data.aws_caller_identity.current.account_id
  region     = data.aws_region.current.name
}

# -------------------------------------------------------------------------------
# LOG GROUPS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_log_group" "logs" {
  for_each = var.log_groups

  name              = each.value.name
  retention_in_days = lookup(each.value, "retention_days", var.default_log_retention_days)
  kms_key_id        = lookup(each.value, "kms_key_id", var.default_kms_key_id)
  skip_destroy      = lookup(each.value, "skip_destroy", false)
  log_group_class   = lookup(each.value, "log_group_class", "STANDARD")

  tags = merge(local.tags, {
    Name        = each.key
    LogGroup    = each.value.name
    Environment = lookup(var.tags, "Environment", "production")
  })
}

# -------------------------------------------------------------------------------
# LOG METRIC FILTERS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_log_metric_filter" "filters" {
  for_each = var.metric_filters

  name           = each.key
  pattern        = each.value.pattern
  log_group_name = each.value.log_group_name

  metric_transformation {
    name          = each.value.metric_name
    namespace     = each.value.namespace
    value         = lookup(each.value, "metric_value", "1")
    default_value = lookup(each.value, "default_value", null)
    unit          = lookup(each.value, "unit", null)
    dimensions    = lookup(each.value, "dimensions", null)
  }

  depends_on = [aws_cloudwatch_log_group.logs]
}

# -------------------------------------------------------------------------------
# METRIC ALARMS - EKS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "eks_cpu" {
  for_each = var.eks_clusters

  alarm_name          = "${var.name_prefix}-eks-${each.key}-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "cpu_evaluation_periods", 3)
  metric_name         = "node_cpu_utilization"
  namespace           = "ContainerInsights"
  period              = lookup(each.value, "cpu_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "cpu_threshold", 80)
  alarm_description   = "EKS cluster ${each.key} CPU utilization exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    ClusterName = each.value.cluster_name
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "eks_memory" {
  for_each = var.eks_clusters

  alarm_name          = "${var.name_prefix}-eks-${each.key}-memory"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "memory_evaluation_periods", 3)
  metric_name         = "node_memory_utilization"
  namespace           = "ContainerInsights"
  period              = lookup(each.value, "memory_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "memory_threshold", 80)
  alarm_description   = "EKS cluster ${each.key} memory utilization exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    ClusterName = each.value.cluster_name
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "eks_pod_restart" {
  for_each = var.eks_clusters

  alarm_name          = "${var.name_prefix}-eks-${each.key}-pod-restarts"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "restart_evaluation_periods", 2)
  metric_name         = "pod_number_of_container_restarts"
  namespace           = "ContainerInsights"
  period              = lookup(each.value, "restart_period", 300)
  statistic           = "Sum"
  threshold           = lookup(each.value, "restart_threshold", 5)
  alarm_description   = "EKS cluster ${each.key} pod restarts exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    ClusterName = each.value.cluster_name
  }

  tags = local.tags
}

# -------------------------------------------------------------------------------
# METRIC ALARMS - RDS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "rds_cpu" {
  for_each = var.rds_clusters

  alarm_name          = "${var.name_prefix}-rds-${each.key}-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "cpu_evaluation_periods", 3)
  metric_name         = "CPUUtilization"
  namespace           = "AWS/RDS"
  period              = lookup(each.value, "cpu_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "cpu_threshold", 80)
  alarm_description   = "RDS cluster ${each.key} CPU utilization exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DBClusterIdentifier = each.value.cluster_identifier
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_connections" {
  for_each = var.rds_clusters

  alarm_name          = "${var.name_prefix}-rds-${each.key}-connections"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "conn_evaluation_periods", 3)
  metric_name         = "DatabaseConnections"
  namespace           = "AWS/RDS"
  period              = lookup(each.value, "conn_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "conn_threshold", 100)
  alarm_description   = "RDS cluster ${each.key} connections exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DBClusterIdentifier = each.value.cluster_identifier
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_freeable_memory" {
  for_each = var.rds_clusters

  alarm_name          = "${var.name_prefix}-rds-${each.key}-memory"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = lookup(each.value, "memory_evaluation_periods", 3)
  metric_name         = "FreeableMemory"
  namespace           = "AWS/RDS"
  period              = lookup(each.value, "memory_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "memory_threshold", 256000000)  # 256MB in bytes
  alarm_description   = "RDS cluster ${each.key} freeable memory is below threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DBClusterIdentifier = each.value.cluster_identifier
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "rds_read_latency" {
  for_each = var.rds_clusters

  alarm_name          = "${var.name_prefix}-rds-${each.key}-read-latency"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "latency_evaluation_periods", 3)
  metric_name         = "ReadLatency"
  namespace           = "AWS/RDS"
  period              = lookup(each.value, "latency_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "read_latency_threshold", 0.02)  # 20ms
  alarm_description   = "RDS cluster ${each.key} read latency exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DBClusterIdentifier = each.value.cluster_identifier
  }

  tags = local.tags
}

# -------------------------------------------------------------------------------
# METRIC ALARMS - ELASTICACHE
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "elasticache_cpu" {
  for_each = var.elasticache_clusters

  alarm_name          = "${var.name_prefix}-redis-${each.key}-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "cpu_evaluation_periods", 2)
  metric_name         = "CPUUtilization"
  namespace           = "AWS/ElastiCache"
  period              = lookup(each.value, "cpu_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "cpu_threshold", 75)
  alarm_description   = "ElastiCache ${each.key} CPU utilization exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    CacheClusterId = each.value.cluster_id
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "elasticache_memory" {
  for_each = var.elasticache_clusters

  alarm_name          = "${var.name_prefix}-redis-${each.key}-memory"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "memory_evaluation_periods", 2)
  metric_name         = "DatabaseMemoryUsagePercentage"
  namespace           = "AWS/ElastiCache"
  period              = lookup(each.value, "memory_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "memory_threshold", 80)
  alarm_description   = "ElastiCache ${each.key} memory utilization exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    CacheClusterId = each.value.cluster_id
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "elasticache_evictions" {
  for_each = var.elasticache_clusters

  alarm_name          = "${var.name_prefix}-redis-${each.key}-evictions"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "eviction_evaluation_periods", 2)
  metric_name         = "Evictions"
  namespace           = "AWS/ElastiCache"
  period              = lookup(each.value, "eviction_period", 300)
  statistic           = "Sum"
  threshold           = lookup(each.value, "eviction_threshold", 100)
  alarm_description   = "ElastiCache ${each.key} evictions exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    CacheClusterId = each.value.cluster_id
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "elasticache_connections" {
  for_each = var.elasticache_clusters

  alarm_name          = "${var.name_prefix}-redis-${each.key}-connections"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "conn_evaluation_periods", 2)
  metric_name         = "CurrConnections"
  namespace           = "AWS/ElastiCache"
  period              = lookup(each.value, "conn_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "conn_threshold", 1000)
  alarm_description   = "ElastiCache ${each.key} connections exceed threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    CacheClusterId = each.value.cluster_id
  }

  tags = local.tags
}

# -------------------------------------------------------------------------------
# METRIC ALARMS - OPENSEARCH
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "opensearch_cpu" {
  for_each = var.opensearch_domains

  alarm_name          = "${var.name_prefix}-opensearch-${each.key}-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "cpu_evaluation_periods", 3)
  metric_name         = "CPUUtilization"
  namespace           = "AWS/ES"
  period              = lookup(each.value, "cpu_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "cpu_threshold", 80)
  alarm_description   = "OpenSearch ${each.key} CPU utilization exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DomainName = each.value.domain_name
    ClientId   = local.account_id
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "opensearch_jvm_memory" {
  for_each = var.opensearch_domains

  alarm_name          = "${var.name_prefix}-opensearch-${each.key}-jvm-memory"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = lookup(each.value, "jvm_evaluation_periods", 3)
  metric_name         = "JVMMemoryPressure"
  namespace           = "AWS/ES"
  period              = lookup(each.value, "jvm_period", 300)
  statistic           = "Average"
  threshold           = lookup(each.value, "jvm_threshold", 80)
  alarm_description   = "OpenSearch ${each.key} JVM memory pressure exceeds threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DomainName = each.value.domain_name
    ClientId   = local.account_id
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "opensearch_storage" {
  for_each = var.opensearch_domains

  alarm_name          = "${var.name_prefix}-opensearch-${each.key}-storage"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = lookup(each.value, "storage_evaluation_periods", 1)
  metric_name         = "FreeStorageSpace"
  namespace           = "AWS/ES"
  period              = lookup(each.value, "storage_period", 300)
  statistic           = "Minimum"
  threshold           = lookup(each.value, "storage_threshold", 20000)  # 20GB in MB
  alarm_description   = "OpenSearch ${each.key} free storage is below threshold"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DomainName = each.value.domain_name
    ClientId   = local.account_id
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "opensearch_cluster_status_red" {
  for_each = var.opensearch_domains

  alarm_name          = "${var.name_prefix}-opensearch-${each.key}-cluster-red"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = lookup(each.value, "status_evaluation_periods", 1)
  metric_name         = "ClusterStatus.red"
  namespace           = "AWS/ES"
  period              = lookup(each.value, "status_period", 60)
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "OpenSearch ${each.key} cluster status is red"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    DomainName = each.value.domain_name
    ClientId   = local.account_id
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "opensearch_cluster_status_yellow" {
  for_each = var.opensearch_domains

  alarm_name          = "${var.name_prefix}-opensearch-${each.key}-cluster-yellow"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = lookup(each.value, "status_evaluation_periods", 1)
  metric_name         = "ClusterStatus.yellow"
  namespace           = "AWS/ES"
  period              = lookup(each.value, "status_period", 60)
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "OpenSearch ${each.key} cluster status is yellow"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions
  treat_missing_data  = "notBreaching"

  dimensions = {
    DomainName = each.value.domain_name
    ClientId   = local.account_id
  }

  tags = local.tags
}

# -------------------------------------------------------------------------------
# CUSTOM METRIC ALARMS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "custom" {
  for_each = var.custom_alarms

  alarm_name          = "${var.name_prefix}-${each.key}"
  comparison_operator = each.value.comparison_operator
  evaluation_periods  = each.value.evaluation_periods
  metric_name         = each.value.metric_name
  namespace           = each.value.namespace
  period              = each.value.period
  statistic           = lookup(each.value, "statistic", "Average")
  threshold           = each.value.threshold
  alarm_description   = lookup(each.value, "description", "Custom alarm for ${each.key}")
  alarm_actions       = lookup(each.value, "alarm_actions", var.alarm_actions)
  ok_actions          = lookup(each.value, "ok_actions", var.ok_actions)
  treat_missing_data  = lookup(each.value, "treat_missing_data", "missing")

  dimensions = lookup(each.value, "dimensions", {})

  tags = local.tags
}

# -------------------------------------------------------------------------------
# COMPOSITE ALARMS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_composite_alarm" "composite" {
  for_each = var.composite_alarms

  alarm_name        = "${var.name_prefix}-${each.key}"
  alarm_description = lookup(each.value, "description", "Composite alarm for ${each.key}")
  alarm_rule        = each.value.alarm_rule

  alarm_actions = lookup(each.value, "alarm_actions", var.alarm_actions)
  ok_actions    = lookup(each.value, "ok_actions", var.ok_actions)

  tags = local.tags
}

# -------------------------------------------------------------------------------
# DASHBOARDS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_dashboard" "main" {
  for_each = var.dashboards

  dashboard_name = "${var.name_prefix}-${each.key}"
  dashboard_body = each.value
}

# EKS Dashboard
resource "aws_cloudwatch_dashboard" "eks" {
  count = length(var.eks_clusters) > 0 && var.create_default_dashboards ? 1 : 0

  dashboard_name = "${var.name_prefix}-eks-dashboard"
  dashboard_body = jsonencode({
    widgets = concat(
      # Header
      [{
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 1
        properties = {
          markdown = "# EKS Cluster Monitoring Dashboard"
        }
      }],
      # CPU and Memory widgets for each cluster
      flatten([
        for idx, cluster in values(var.eks_clusters) : [
          {
            type   = "metric"
            x      = 0
            y      = 1 + (idx * 6)
            width  = 12
            height = 6
            properties = {
              title  = "${cluster.cluster_name} - CPU Utilization"
              region = local.region
              metrics = [
                ["ContainerInsights", "node_cpu_utilization", "ClusterName", cluster.cluster_name, { stat = "Average" }]
              ]
              period = 300
              view   = "timeSeries"
            }
          },
          {
            type   = "metric"
            x      = 12
            y      = 1 + (idx * 6)
            width  = 12
            height = 6
            properties = {
              title  = "${cluster.cluster_name} - Memory Utilization"
              region = local.region
              metrics = [
                ["ContainerInsights", "node_memory_utilization", "ClusterName", cluster.cluster_name, { stat = "Average" }]
              ]
              period = 300
              view   = "timeSeries"
            }
          }
        ]
      ])
    )
  })
}

# RDS Dashboard
resource "aws_cloudwatch_dashboard" "rds" {
  count = length(var.rds_clusters) > 0 && var.create_default_dashboards ? 1 : 0

  dashboard_name = "${var.name_prefix}-rds-dashboard"
  dashboard_body = jsonencode({
    widgets = concat(
      [{
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 1
        properties = {
          markdown = "# RDS Aurora Monitoring Dashboard"
        }
      }],
      flatten([
        for idx, cluster in values(var.rds_clusters) : [
          {
            type   = "metric"
            x      = 0
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${cluster.cluster_identifier} - CPU"
              region = local.region
              metrics = [
                ["AWS/RDS", "CPUUtilization", "DBClusterIdentifier", cluster.cluster_identifier]
              ]
              period = 300
            }
          },
          {
            type   = "metric"
            x      = 8
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${cluster.cluster_identifier} - Connections"
              region = local.region
              metrics = [
                ["AWS/RDS", "DatabaseConnections", "DBClusterIdentifier", cluster.cluster_identifier]
              ]
              period = 300
            }
          },
          {
            type   = "metric"
            x      = 16
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${cluster.cluster_identifier} - Latency"
              region = local.region
              metrics = [
                ["AWS/RDS", "ReadLatency", "DBClusterIdentifier", cluster.cluster_identifier],
                [".", "WriteLatency", ".", "."]
              ]
              period = 300
            }
          }
        ]
      ])
    )
  })
}

# ElastiCache Dashboard
resource "aws_cloudwatch_dashboard" "elasticache" {
  count = length(var.elasticache_clusters) > 0 && var.create_default_dashboards ? 1 : 0

  dashboard_name = "${var.name_prefix}-elasticache-dashboard"
  dashboard_body = jsonencode({
    widgets = concat(
      [{
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 1
        properties = {
          markdown = "# ElastiCache Redis Monitoring Dashboard"
        }
      }],
      flatten([
        for idx, cluster in values(var.elasticache_clusters) : [
          {
            type   = "metric"
            x      = 0
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${cluster.cluster_id} - CPU/Memory"
              region = local.region
              metrics = [
                ["AWS/ElastiCache", "CPUUtilization", "CacheClusterId", cluster.cluster_id],
                [".", "DatabaseMemoryUsagePercentage", ".", "."]
              ]
              period = 300
            }
          },
          {
            type   = "metric"
            x      = 8
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${cluster.cluster_id} - Cache Hits/Misses"
              region = local.region
              metrics = [
                ["AWS/ElastiCache", "CacheHits", "CacheClusterId", cluster.cluster_id],
                [".", "CacheMisses", ".", "."]
              ]
              period = 300
            }
          },
          {
            type   = "metric"
            x      = 16
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${cluster.cluster_id} - Connections/Evictions"
              region = local.region
              metrics = [
                ["AWS/ElastiCache", "CurrConnections", "CacheClusterId", cluster.cluster_id],
                [".", "Evictions", ".", "."]
              ]
              period = 300
            }
          }
        ]
      ])
    )
  })
}

# OpenSearch Dashboard
resource "aws_cloudwatch_dashboard" "opensearch" {
  count = length(var.opensearch_domains) > 0 && var.create_default_dashboards ? 1 : 0

  dashboard_name = "${var.name_prefix}-opensearch-dashboard"
  dashboard_body = jsonencode({
    widgets = concat(
      [{
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 1
        properties = {
          markdown = "# OpenSearch Monitoring Dashboard"
        }
      }],
      flatten([
        for idx, domain in values(var.opensearch_domains) : [
          {
            type   = "metric"
            x      = 0
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${domain.domain_name} - CPU/JVM"
              region = local.region
              metrics = [
                ["AWS/ES", "CPUUtilization", "DomainName", domain.domain_name, "ClientId", local.account_id],
                [".", "JVMMemoryPressure", ".", ".", ".", "."]
              ]
              period = 300
            }
          },
          {
            type   = "metric"
            x      = 8
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${domain.domain_name} - Storage"
              region = local.region
              metrics = [
                ["AWS/ES", "FreeStorageSpace", "DomainName", domain.domain_name, "ClientId", local.account_id]
              ]
              period = 300
            }
          },
          {
            type   = "metric"
            x      = 16
            y      = 1 + (idx * 6)
            width  = 8
            height = 6
            properties = {
              title  = "${domain.domain_name} - Cluster Status"
              region = local.region
              metrics = [
                ["AWS/ES", "ClusterStatus.green", "DomainName", domain.domain_name, "ClientId", local.account_id],
                [".", "ClusterStatus.yellow", ".", ".", ".", "."],
                [".", "ClusterStatus.red", ".", ".", ".", "."]
              ]
              period = 60
            }
          }
        ]
      ])
    )
  })
}

# API Overview Dashboard
resource "aws_cloudwatch_dashboard" "api_overview" {
  count = var.create_api_dashboard ? 1 : 0

  dashboard_name = "${var.name_prefix}-api-overview"
  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 1
        properties = {
          markdown = "# API Gateway Overview Dashboard - Marketing Platform"
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 1
        width  = 12
        height = 6
        properties = {
          title  = "API Request Count"
          region = local.region
          metrics = [
            for api_name in var.api_gateway_names : ["AWS/ApiGateway", "Count", "ApiName", api_name]
          ]
          period = 300
          stat   = "Sum"
          view   = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 1
        width  = 12
        height = 6
        properties = {
          title  = "API Latency (p99)"
          region = local.region
          metrics = [
            for api_name in var.api_gateway_names : ["AWS/ApiGateway", "Latency", "ApiName", api_name, { stat = "p99" }]
          ]
          period = 300
          view   = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 7
        width  = 12
        height = 6
        properties = {
          title  = "4XX Errors"
          region = local.region
          metrics = [
            for api_name in var.api_gateway_names : ["AWS/ApiGateway", "4XXError", "ApiName", api_name]
          ]
          period = 300
          stat   = "Sum"
          view   = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 7
        width  = 12
        height = 6
        properties = {
          title  = "5XX Errors"
          region = local.region
          metrics = [
            for api_name in var.api_gateway_names : ["AWS/ApiGateway", "5XXError", "ApiName", api_name]
          ]
          period = 300
          stat   = "Sum"
          view   = "timeSeries"
        }
      }
    ]
  })
}

# -------------------------------------------------------------------------------
# SUBSCRIPTION FILTERS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_log_subscription_filter" "filters" {
  for_each = var.subscription_filters

  name            = each.key
  log_group_name  = each.value.log_group_name
  filter_pattern  = each.value.filter_pattern
  destination_arn = each.value.destination_arn
  role_arn        = lookup(each.value, "role_arn", null)
  distribution    = lookup(each.value, "distribution", "ByLogStream")

  depends_on = [aws_cloudwatch_log_group.logs]
}

# -------------------------------------------------------------------------------
# INSIGHTS QUERY DEFINITIONS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_query_definition" "queries" {
  for_each = var.insight_queries

  name            = "${var.name_prefix}-${each.key}"
  log_group_names = each.value.log_group_names
  query_string    = each.value.query_string
}
