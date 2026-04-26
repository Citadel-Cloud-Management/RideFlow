################################################################################
# OpenSearch Domain Module for Marketing Platform
# Purpose: SEO analytics and search capabilities
################################################################################

locals {
  domain_name = "${var.name_prefix}-opensearch"
}

################################################################################
# Security Group
################################################################################

resource "aws_security_group" "opensearch" {
  name        = "${local.domain_name}-sg"
  description = "Security group for OpenSearch domain"
  vpc_id      = var.vpc_id

  tags = merge(
    var.tags,
    {
      Name = "${local.domain_name}-sg"
    }
  )
}

resource "aws_security_group_rule" "opensearch_ingress_https" {
  type              = "ingress"
  from_port         = 443
  to_port           = 443
  protocol          = "tcp"
  cidr_blocks       = var.allowed_cidr_blocks
  security_group_id = aws_security_group.opensearch.id
  description       = "Allow HTTPS access from allowed CIDR blocks"
}

resource "aws_security_group_rule" "opensearch_egress" {
  type              = "egress"
  from_port         = 0
  to_port           = 0
  protocol          = "-1"
  cidr_blocks       = ["0.0.0.0/0"]
  security_group_id = aws_security_group.opensearch.id
  description       = "Allow all outbound traffic"
}

################################################################################
# IAM Service-Linked Role
################################################################################

data "aws_iam_policy_document" "opensearch_access_policy" {
  statement {
    effect = "Allow"

    principals {
      type        = "AWS"
      identifiers = ["*"]
    }

    actions = [
      "es:ESHttpDelete",
      "es:ESHttpGet",
      "es:ESHttpHead",
      "es:ESHttpPost",
      "es:ESHttpPut",
      "es:ESHttpPatch"
    ]

    resources = [
      "arn:aws:es:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:domain/${local.domain_name}/*"
    ]
  }
}

data "aws_region" "current" {}
data "aws_caller_identity" "current" {}

################################################################################
# OpenSearch Domain
################################################################################

resource "aws_opensearch_domain" "this" {
  domain_name    = local.domain_name
  engine_version = var.engine_version

  cluster_config {
    instance_type            = var.instance_type
    instance_count           = var.instance_count
    dedicated_master_enabled = var.dedicated_master_enabled
    dedicated_master_type    = var.dedicated_master_enabled ? var.dedicated_master_type : null
    dedicated_master_count   = var.dedicated_master_enabled ? var.dedicated_master_count : null
    zone_awareness_enabled   = var.zone_awareness

    dynamic "zone_awareness_config" {
      for_each = var.zone_awareness ? [1] : []
      content {
        availability_zone_count = min(length(var.subnet_ids), 3)
      }
    }

    warm_enabled = var.warm_enabled
    warm_type    = var.warm_enabled ? var.warm_type : null
    warm_count   = var.warm_enabled ? var.warm_count : null
  }

  ebs_options {
    ebs_enabled = true
    volume_type = var.ebs_volume_type
    volume_size = var.ebs_volume_size
    iops        = var.ebs_volume_type == "gp3" ? var.ebs_iops : null
    throughput  = var.ebs_volume_type == "gp3" ? var.ebs_throughput : null
  }

  vpc_options {
    subnet_ids         = var.zone_awareness ? slice(var.subnet_ids, 0, min(length(var.subnet_ids), 3)) : [var.subnet_ids[0]]
    security_group_ids = [aws_security_group.opensearch.id]
  }

  encrypt_at_rest {
    enabled    = var.encrypt_at_rest
    kms_key_id = var.kms_key_arn
  }

  node_to_node_encryption {
    enabled = var.node_to_node_encryption
  }

  domain_endpoint_options {
    enforce_https       = true
    tls_security_policy = "Policy-Min-TLS-1-2-2019-07"

    custom_endpoint_enabled         = var.custom_endpoint_enabled
    custom_endpoint                 = var.custom_endpoint_enabled ? var.custom_endpoint : null
    custom_endpoint_certificate_arn = var.custom_endpoint_enabled ? var.custom_endpoint_certificate_arn : null
  }

  advanced_security_options {
    enabled                        = var.advanced_security_enabled
    anonymous_auth_enabled         = false
    internal_user_database_enabled = var.internal_user_database_enabled

    dynamic "master_user_options" {
      for_each = var.advanced_security_enabled && var.internal_user_database_enabled ? [1] : []
      content {
        master_user_name     = var.master_user_name
        master_user_password = var.master_user_password
      }
    }

    dynamic "master_user_options" {
      for_each = var.advanced_security_enabled && !var.internal_user_database_enabled && var.master_user_arn != null ? [1] : []
      content {
        master_user_arn = var.master_user_arn
      }
    }
  }

  # Cognito Authentication (optional)
  dynamic "cognito_options" {
    for_each = var.cognito_enabled ? [1] : []
    content {
      enabled          = true
      identity_pool_id = var.cognito_identity_pool_id
      role_arn         = var.cognito_role_arn
      user_pool_id     = var.cognito_user_pool_id
    }
  }

  access_policies = data.aws_iam_policy_document.opensearch_access_policy.json

  advanced_options = {
    "rest.action.multi.allow_explicit_index" = "true"
    "indices.fielddata.cache.size"           = var.fielddata_cache_size
    "indices.query.bool.max_clause_count"    = var.max_clause_count
  }

  log_publishing_options {
    cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_index_slow_logs.arn
    log_type                 = "INDEX_SLOW_LOGS"
    enabled                  = var.logging_enabled
  }

  log_publishing_options {
    cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_search_slow_logs.arn
    log_type                 = "SEARCH_SLOW_LOGS"
    enabled                  = var.logging_enabled
  }

  log_publishing_options {
    cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_es_application_logs.arn
    log_type                 = "ES_APPLICATION_LOGS"
    enabled                  = var.logging_enabled
  }

  auto_tune_options {
    desired_state       = var.auto_tune_enabled ? "ENABLED" : "DISABLED"
    rollback_on_disable = "NO_ROLLBACK"

    dynamic "maintenance_schedule" {
      for_each = var.auto_tune_enabled && var.auto_tune_maintenance_schedule != null ? [var.auto_tune_maintenance_schedule] : []
      content {
        start_at = maintenance_schedule.value.start_at
        duration {
          value = maintenance_schedule.value.duration_value
          unit  = maintenance_schedule.value.duration_unit
        }
        cron_expression_for_recurrence = maintenance_schedule.value.cron_expression
      }
    }
  }

  tags = merge(
    var.tags,
    {
      Name = local.domain_name
    }
  )

  depends_on = [
    aws_cloudwatch_log_resource_policy.opensearch_logs
  ]
}

################################################################################
# CloudWatch Log Groups for OpenSearch Logs
################################################################################

resource "aws_cloudwatch_log_group" "opensearch_index_slow_logs" {
  name              = "/aws/opensearch/${local.domain_name}/index-slow-logs"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn

  tags = var.tags
}

resource "aws_cloudwatch_log_group" "opensearch_search_slow_logs" {
  name              = "/aws/opensearch/${local.domain_name}/search-slow-logs"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn

  tags = var.tags
}

resource "aws_cloudwatch_log_group" "opensearch_es_application_logs" {
  name              = "/aws/opensearch/${local.domain_name}/es-application-logs"
  retention_in_days = var.log_retention_days
  kms_key_id        = var.kms_key_arn

  tags = var.tags
}

resource "aws_cloudwatch_log_resource_policy" "opensearch_logs" {
  policy_name = "${local.domain_name}-log-policy"

  policy_document = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "es.amazonaws.com"
        }
        Action = [
          "logs:PutLogEvents",
          "logs:PutLogEventsBatch",
          "logs:CreateLogStream"
        ]
        Resource = [
          "${aws_cloudwatch_log_group.opensearch_index_slow_logs.arn}:*",
          "${aws_cloudwatch_log_group.opensearch_search_slow_logs.arn}:*",
          "${aws_cloudwatch_log_group.opensearch_es_application_logs.arn}:*"
        ]
      }
    ]
  })
}

################################################################################
# CloudWatch Alarms
################################################################################

resource "aws_cloudwatch_metric_alarm" "cluster_status_red" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${local.domain_name}-cluster-status-red"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "ClusterStatus.red"
  namespace           = "AWS/ES"
  period              = 60
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "OpenSearch cluster status is RED"
  alarm_actions       = var.alarm_sns_topic_arns
  ok_actions          = var.alarm_sns_topic_arns
  treat_missing_data  = "notBreaching"

  dimensions = {
    DomainName = aws_opensearch_domain.this.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "cluster_status_yellow" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${local.domain_name}-cluster-status-yellow"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "ClusterStatus.yellow"
  namespace           = "AWS/ES"
  period              = 60
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "OpenSearch cluster status is YELLOW"
  alarm_actions       = var.alarm_sns_topic_arns
  ok_actions          = var.alarm_sns_topic_arns
  treat_missing_data  = "notBreaching"

  dimensions = {
    DomainName = aws_opensearch_domain.this.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "free_storage_space" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${local.domain_name}-free-storage-space"
  comparison_operator = "LessThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "FreeStorageSpace"
  namespace           = "AWS/ES"
  period              = 60
  statistic           = "Minimum"
  threshold           = var.free_storage_space_threshold
  alarm_description   = "OpenSearch free storage space is below threshold"
  alarm_actions       = var.alarm_sns_topic_arns
  ok_actions          = var.alarm_sns_topic_arns
  treat_missing_data  = "notBreaching"

  dimensions = {
    DomainName = aws_opensearch_domain.this.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "cpu_utilization" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${local.domain_name}-cpu-utilization"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 3
  metric_name         = "CPUUtilization"
  namespace           = "AWS/ES"
  period              = 300
  statistic           = "Average"
  threshold           = var.cpu_utilization_threshold
  alarm_description   = "OpenSearch CPU utilization is above threshold"
  alarm_actions       = var.alarm_sns_topic_arns
  ok_actions          = var.alarm_sns_topic_arns
  treat_missing_data  = "notBreaching"

  dimensions = {
    DomainName = aws_opensearch_domain.this.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "jvm_memory_pressure" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${local.domain_name}-jvm-memory-pressure"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 3
  metric_name         = "JVMMemoryPressure"
  namespace           = "AWS/ES"
  period              = 300
  statistic           = "Average"
  threshold           = var.jvm_memory_pressure_threshold
  alarm_description   = "OpenSearch JVM memory pressure is above threshold"
  alarm_actions       = var.alarm_sns_topic_arns
  ok_actions          = var.alarm_sns_topic_arns
  treat_missing_data  = "notBreaching"

  dimensions = {
    DomainName = aws_opensearch_domain.this.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  tags = var.tags
}
