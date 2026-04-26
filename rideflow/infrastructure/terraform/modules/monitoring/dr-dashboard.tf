# ===========================================
# DR Metrics Dashboard (AWS CloudWatch)
# ===========================================
# SRE-002: DR drill frequency and visibility
# SRE-001: Backup restore SLA metrics
# ===========================================

# ---------------------------------------------
# DR Metrics Dashboard
# ---------------------------------------------
resource "aws_cloudwatch_dashboard" "dr_metrics" {
  dashboard_name = "${var.resource_prefix}-dr-metrics"
  dashboard_body = jsonencode({
    widgets = [
      # Row 1: DR Status Overview
      {
        type   = "text"
        x      = 0
        y      = 0
        width  = 24
        height = 1
        properties = {
          markdown = "# Disaster Recovery Metrics Dashboard\n**Primary Region**: ${var.aws_region} | **DR Region**: ${var.dr_region} | **Last Updated**: ${timestamp()}"
        }
      },
      # Row 2: Backup Job Status
      {
        type   = "metric"
        x      = 0
        y      = 1
        width  = 8
        height = 6
        properties = {
          title  = "Backup Job Success Rate (24h)"
          region = var.aws_region
          metrics = [
            ["AWS/Backup", "NumberOfBackupJobsCompleted", "BackupVaultName", var.backup_vault_name, { color = "#2ca02c", label = "Completed" }],
            [".", "NumberOfBackupJobsFailed", ".", ".", { color = "#d62728", label = "Failed" }]
          ]
          period = 86400
          stat   = "Sum"
          view   = "timeSeries"
          stacked = true
        }
      },
      {
        type   = "metric"
        x      = 8
        y      = 1
        width  = 8
        height = 6
        properties = {
          title  = "Cross-Region Copy Jobs (24h)"
          region = var.aws_region
          metrics = [
            ["AWS/Backup", "NumberOfCopyJobsCompleted", "BackupVaultName", var.backup_vault_name, { color = "#2ca02c", label = "Completed" }],
            [".", "NumberOfCopyJobsFailed", ".", ".", { color = "#d62728", label = "Failed" }]
          ]
          period = 86400
          stat   = "Sum"
          view   = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 16
        y      = 1
        width  = 8
        height = 6
        properties = {
          title  = "Restore Job Status (30d)"
          region = var.aws_region
          metrics = [
            ["AWS/Backup", "NumberOfRestoreJobsCompleted", "BackupVaultName", var.backup_vault_name, { color = "#2ca02c" }],
            [".", "NumberOfRestoreJobsFailed", ".", ".", { color = "#d62728" }]
          ]
          period = 2592000
          stat   = "Sum"
          view   = "singleValue"
        }
      },
      # Row 3: RTO/RPO Metrics
      {
        type   = "text"
        x      = 0
        y      = 7
        width  = 24
        height = 1
        properties = {
          markdown = "## RTO/RPO Metrics"
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 8
        width  = 6
        height = 6
        properties = {
          title  = "Database Replication Lag"
          region = var.aws_region
          metrics = [
            ["AWS/RDS", "ReplicaLag", "DBInstanceIdentifier", "${var.rds_instance_id}-replica", { color = "#1f77b4" }]
          ]
          period = 60
          stat   = "Average"
          view   = "gauge"
          yAxis = {
            left = { min = 0, max = 300 }
          }
          annotations = {
            horizontal = [
              { value = 60, color = "#ff7f0e", label = "Warning (1 min)" },
              { value = 300, color = "#d62728", label = "Critical (5 min)" }
            ]
          }
        }
      },
      {
        type   = "metric"
        x      = 6
        y      = 8
        width  = 6
        height = 6
        properties = {
          title  = "Last Backup Age (hours)"
          region = var.aws_region
          metrics = [
            [{ expression = "(TIME_SERIES_SECONDS_SINCE_LAST_VALUE([\"AWS/Backup\", \"NumberOfBackupJobsCompleted\", \"BackupVaultName\", \"${var.backup_vault_name}\"]))/3600", label = "Hours Since Last Backup", id = "e1" }]
          ]
          period = 3600
          stat   = "Average"
          view   = "singleValue"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 8
        width  = 6
        height = 6
        properties = {
          title  = "Backup Restore Time (Last Test)"
          region = var.aws_region
          metrics = [
            ["RideFlow/DR", "RestoreTimeSeconds", "TestType", "PITR", { color = "#1f77b4", label = "PITR" }],
            [".", ".", ".", "FullRestore", { color = "#ff7f0e", label = "Full" }],
            [".", ".", ".", "CrossRegion", { color = "#2ca02c", label = "Cross-Region" }]
          ]
          period = 86400
          stat   = "Average"
          view   = "bar"
          annotations = {
            horizontal = [
              { value = 3600, color = "#ff7f0e", label = "RTO Target (1h)" }
            ]
          }
        }
      },
      {
        type   = "metric"
        x      = 18
        y      = 8
        width  = 6
        height = 6
        properties = {
          title  = "Data Loss (Last Test)"
          region = var.aws_region
          metrics = [
            ["RideFlow/DR", "DataLossSeconds", "TestType", "PITR", { color = "#1f77b4" }]
          ]
          period = 86400
          stat   = "Average"
          view   = "singleValue"
          annotations = {
            horizontal = [
              { value = 300, color = "#d62728", label = "RPO Target (5 min)" }
            ]
          }
        }
      },
      # Row 4: DR Drill Metrics
      {
        type   = "text"
        x      = 0
        y      = 14
        width  = 24
        height = 1
        properties = {
          markdown = "## DR Drill Metrics"
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 15
        width  = 8
        height = 6
        properties = {
          title  = "DR Drills Completed (This Year)"
          region = var.aws_region
          metrics = [
            ["RideFlow/DR", "DrillCompleted", "DrillType", "Tabletop", { color = "#1f77b4", label = "Tabletop" }],
            [".", ".", ".", "ComponentFailover", { color = "#ff7f0e", label = "Component" }],
            [".", ".", ".", "FullDR", { color = "#2ca02c", label = "Full DR" }]
          ]
          period = 2592000
          stat   = "Sum"
          view   = "bar"
        }
      },
      {
        type   = "metric"
        x      = 8
        y      = 15
        width  = 8
        height = 6
        properties = {
          title  = "Drill Success Rate"
          region = var.aws_region
          metrics = [
            ["RideFlow/DR", "DrillPassed", { color = "#2ca02c", label = "Passed" }],
            [".", "DrillFailed", { color = "#d62728", label = "Failed" }]
          ]
          period = 2592000
          stat   = "Sum"
          view   = "pie"
        }
      },
      {
        type   = "metric"
        x      = 16
        y      = 15
        width  = 8
        height = 6
        properties = {
          title  = "Days Since Last DR Drill"
          region = var.aws_region
          metrics = [
            ["RideFlow/DR", "DaysSinceLastDrill", { color = "#1f77b4" }]
          ]
          period = 86400
          stat   = "Maximum"
          view   = "singleValue"
          annotations = {
            horizontal = [
              { value = 30, color = "#ff7f0e", label = "Warning (30 days)" },
              { value = 45, color = "#d62728", label = "Overdue (45 days)" }
            ]
          }
        }
      },
      # Row 5: Cross-Region Health
      {
        type   = "text"
        x      = 0
        y      = 21
        width  = 24
        height = 1
        properties = {
          markdown = "## Cross-Region Infrastructure Health"
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 22
        width  = 12
        height = 6
        properties = {
          title  = "Primary Region - EKS Health"
          region = var.aws_region
          metrics = [
            ["AWS/EKS", "cluster_node_count", "ClusterName", var.eks_cluster_name, { color = "#2ca02c", label = "Healthy Nodes" }],
            [".", "cluster_failed_node_count", ".", ".", { color = "#d62728", label = "Failed Nodes" }]
          ]
          period = 300
          stat   = "Average"
          view   = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 22
        width  = 12
        height = 6
        properties = {
          title  = "DR Region - EKS Health"
          region = var.dr_region
          metrics = [
            ["AWS/EKS", "cluster_node_count", "ClusterName", "${var.eks_cluster_name}-dr", { color = "#2ca02c", label = "Healthy Nodes" }],
            [".", "cluster_failed_node_count", ".", ".", { color = "#d62728", label = "Failed Nodes" }]
          ]
          period = 300
          stat   = "Average"
          view   = "timeSeries"
        }
      },
      # Row 6: Backup Vault Comparison
      {
        type   = "metric"
        x      = 0
        y      = 28
        width  = 12
        height = 6
        properties = {
          title  = "Primary Vault - Recovery Points"
          region = var.aws_region
          metrics = [
            ["AWS/Backup", "NumberOfRecoveryPoints", "BackupVaultName", var.backup_vault_name, { color = "#1f77b4" }]
          ]
          period = 86400
          stat   = "Maximum"
          view   = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 28
        width  = 12
        height = 6
        properties = {
          title  = "DR Vault - Recovery Points"
          region = var.dr_region
          metrics = [
            ["AWS/Backup", "NumberOfRecoveryPoints", "BackupVaultName", "${var.backup_vault_name}-dr", { color = "#1f77b4" }]
          ]
          period = 86400
          stat   = "Maximum"
          view   = "timeSeries"
        }
      },
      # Row 7: SLA Compliance
      {
        type   = "text"
        x      = 0
        y      = 34
        width  = 24
        height = 1
        properties = {
          markdown = "## Backup & DR SLA Compliance"
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 35
        width  = 8
        height = 6
        properties = {
          title  = "Backup SLA Compliance"
          region = var.aws_region
          metrics = [
            [{ expression = "100 * m1 / (m1 + m2)", label = "% Success", id = "e1" }],
            ["AWS/Backup", "NumberOfBackupJobsCompleted", "BackupVaultName", var.backup_vault_name, { id = "m1", visible = false }],
            [".", "NumberOfBackupJobsFailed", ".", ".", { id = "m2", visible = false }]
          ]
          period = 604800
          stat   = "Sum"
          view   = "gauge"
          yAxis = {
            left = { min = 0, max = 100 }
          }
          annotations = {
            horizontal = [
              { value = 99, color = "#2ca02c", label = "SLA (99%)" },
              { value = 95, color = "#ff7f0e", label = "Warning (95%)" }
            ]
          }
        }
      },
      {
        type   = "metric"
        x      = 8
        y      = 35
        width  = 8
        height = 6
        properties = {
          title  = "Cross-Region Copy SLA"
          region = var.aws_region
          metrics = [
            [{ expression = "100 * m1 / (m1 + m2)", label = "% Success", id = "e1" }],
            ["AWS/Backup", "NumberOfCopyJobsCompleted", "BackupVaultName", var.backup_vault_name, { id = "m1", visible = false }],
            [".", "NumberOfCopyJobsFailed", ".", ".", { id = "m2", visible = false }]
          ]
          period = 604800
          stat   = "Sum"
          view   = "gauge"
          yAxis = {
            left = { min = 0, max = 100 }
          }
        }
      },
      {
        type   = "metric"
        x      = 16
        y      = 35
        width  = 8
        height = 6
        properties = {
          title  = "DR Readiness Score"
          region = var.aws_region
          metrics = [
            ["RideFlow/DR", "ReadinessScore", { color = "#1f77b4" }]
          ]
          period = 86400
          stat   = "Average"
          view   = "gauge"
          yAxis = {
            left = { min = 0, max = 100 }
          }
          annotations = {
            horizontal = [
              { value = 90, color = "#2ca02c", label = "Good (90%)" },
              { value = 75, color = "#ff7f0e", label = "Warning (75%)" },
              { value = 50, color = "#d62728", label = "Critical (50%)" }
            ]
          }
        }
      }
    ]
  })
}

# ---------------------------------------------
# Custom Metrics for DR Tracking
# ---------------------------------------------
resource "aws_cloudwatch_log_metric_filter" "dr_drill_completed" {
  name           = "${var.resource_prefix}-dr-drill-completed"
  pattern        = "[timestamp, level=INFO, message=\"DR drill completed*\"]"
  log_group_name = aws_cloudwatch_log_group.app.name

  metric_transformation {
    name          = "DrillCompleted"
    namespace     = "RideFlow/DR"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_log_metric_filter" "dr_drill_passed" {
  name           = "${var.resource_prefix}-dr-drill-passed"
  pattern        = "[timestamp, level=INFO, message=\"DR drill result: PASS*\"]"
  log_group_name = aws_cloudwatch_log_group.app.name

  metric_transformation {
    name          = "DrillPassed"
    namespace     = "RideFlow/DR"
    value         = "1"
    default_value = "0"
  }
}

resource "aws_cloudwatch_log_metric_filter" "dr_drill_failed" {
  name           = "${var.resource_prefix}-dr-drill-failed"
  pattern        = "[timestamp, level=ERROR, message=\"DR drill result: FAIL*\"]"
  log_group_name = aws_cloudwatch_log_group.app.name

  metric_transformation {
    name          = "DrillFailed"
    namespace     = "RideFlow/DR"
    value         = "1"
    default_value = "0"
  }
}

# ---------------------------------------------
# DR Dashboard Alarms
# ---------------------------------------------
resource "aws_cloudwatch_metric_alarm" "dr_drill_overdue" {
  alarm_name          = "${var.resource_prefix}-dr-drill-overdue"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "DaysSinceLastDrill"
  namespace           = "RideFlow/DR"
  period              = 86400
  statistic           = "Maximum"
  threshold           = 45
  alarm_description   = "DR drill is overdue - more than 45 days since last drill"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "backup_sla_breach" {
  alarm_name          = "${var.resource_prefix}-backup-sla-breach"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 1
  threshold           = 99
  alarm_description   = "Backup SLA below 99% - investigate backup failures"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  metric_query {
    id          = "e1"
    expression  = "100 * m1 / (m1 + m2)"
    label       = "Backup Success Rate"
    return_data = true
  }

  metric_query {
    id = "m1"
    metric {
      metric_name = "NumberOfBackupJobsCompleted"
      namespace   = "AWS/Backup"
      period      = 604800
      stat        = "Sum"
      dimensions = {
        BackupVaultName = var.backup_vault_name
      }
    }
  }

  metric_query {
    id = "m2"
    metric {
      metric_name = "NumberOfBackupJobsFailed"
      namespace   = "AWS/Backup"
      period      = 604800
      stat        = "Sum"
      dimensions = {
        BackupVaultName = var.backup_vault_name
      }
    }
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "replication_lag_high" {
  alarm_name          = "${var.resource_prefix}-replication-lag-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "ReplicaLag"
  namespace           = "AWS/RDS"
  period              = 60
  statistic           = "Average"
  threshold           = 300
  alarm_description   = "Database replication lag exceeds 5 minutes - RPO at risk"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  dimensions = {
    DBInstanceIdentifier = "${var.rds_instance_id}-replica"
  }

  tags = var.tags
}
