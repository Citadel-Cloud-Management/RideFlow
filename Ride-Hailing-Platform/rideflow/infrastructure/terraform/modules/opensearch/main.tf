# ===========================================
# RideFlow OpenSearch Module (Amazon OpenSearch Service)
# ===========================================

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  is_prod = var.environment == "prod" || var.environment == "production"
}

# ----------------------------------------------
# KMS Key for OpenSearch Encryption at Rest
# ----------------------------------------------

resource "aws_kms_key" "opensearch" {
  count                   = var.create_kms_key ? 1 : 0
  description             = "Customer-managed KMS key for ${var.domain_name} OpenSearch encryption"
  deletion_window_in_days = 30
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EnableIAMUserPermissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "AllowOpenSearchToUseTheKey"
        Effect = "Allow"
        Principal = {
          Service = "es.amazonaws.com"
        }
        Action = [
          "kms:GenerateDataKey*",
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:ReEncrypt*",
          "kms:DescribeKey"
        ]
        Resource = "*"
      }
    ]
  })

  tags = merge(var.tags, {
    Name = "${var.domain_name}-opensearch-key"
  })
}

resource "aws_kms_alias" "opensearch" {
  count         = var.create_kms_key ? 1 : 0
  name          = "alias/${var.domain_name}-opensearch"
  target_key_id = aws_kms_key.opensearch[0].key_id
}

locals {
  kms_key_arn = var.create_kms_key ? aws_kms_key.opensearch[0].arn : var.kms_key_arn
}

# ----------------------------------------------
# Security Group
# ----------------------------------------------

resource "aws_security_group" "opensearch" {
  name_prefix = "${var.domain_name}-opensearch-"
  description = "Security group for ${var.domain_name} OpenSearch domain"
  vpc_id      = var.vpc_id

  ingress {
    description     = "HTTPS from EKS nodes"
    from_port       = 443
    to_port         = 443
    protocol        = "tcp"
    security_groups = [var.eks_security_group_id]
  }

  ingress {
    description = "HTTPS from additional allowed security groups"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    security_groups = var.additional_security_group_ids
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(var.tags, {
    Name = "${var.domain_name}-opensearch"
  })

  lifecycle {
    create_before_destroy = true
  }
}

# ----------------------------------------------
# CloudWatch Log Groups for OpenSearch Logs
# ----------------------------------------------

resource "aws_cloudwatch_log_group" "opensearch_index_slow" {
  name              = "/aws/opensearch/${var.domain_name}/index-slow-logs"
  retention_in_days = local.is_prod ? 90 : 14

  tags = merge(var.tags, {
    Name = "${var.domain_name}-opensearch-index-slow-logs"
  })
}

resource "aws_cloudwatch_log_group" "opensearch_search_slow" {
  name              = "/aws/opensearch/${var.domain_name}/search-slow-logs"
  retention_in_days = local.is_prod ? 90 : 14

  tags = merge(var.tags, {
    Name = "${var.domain_name}-opensearch-search-slow-logs"
  })
}

resource "aws_cloudwatch_log_group" "opensearch_es_application" {
  name              = "/aws/opensearch/${var.domain_name}/es-application-logs"
  retention_in_days = local.is_prod ? 90 : 14

  tags = merge(var.tags, {
    Name = "${var.domain_name}-opensearch-application-logs"
  })
}

# CloudWatch log resource policy allowing OpenSearch to write logs
resource "aws_cloudwatch_log_resource_policy" "opensearch" {
  policy_name = "${var.domain_name}-opensearch-log-policy"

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
          "${aws_cloudwatch_log_group.opensearch_index_slow.arn}:*",
          "${aws_cloudwatch_log_group.opensearch_search_slow.arn}:*",
          "${aws_cloudwatch_log_group.opensearch_es_application.arn}:*",
        ]
      }
    ]
  })
}

# ----------------------------------------------
# IAM Service-Linked Role
# ----------------------------------------------

resource "aws_iam_service_linked_role" "opensearch" {
  count            = var.create_service_linked_role ? 1 : 0
  aws_service_name = "opensearchservice.amazonaws.com"
  description      = "Service-linked role for Amazon OpenSearch Service"
}

# ----------------------------------------------
# S3 Bucket for Automated Snapshots
# ----------------------------------------------

resource "aws_s3_bucket" "opensearch_snapshots" {
  count  = var.enable_snapshot_to_s3 ? 1 : 0
  bucket = "${var.domain_name}-opensearch-snapshots-${data.aws_caller_identity.current.account_id}"

  tags = merge(var.tags, {
    Name = "${var.domain_name}-opensearch-snapshots"
  })
}

resource "aws_s3_bucket_lifecycle_configuration" "opensearch_snapshots" {
  count  = var.enable_snapshot_to_s3 ? 1 : 0
  bucket = aws_s3_bucket.opensearch_snapshots[0].id

  rule {
    id     = "archive-old-snapshots"
    status = "Enabled"

    transition {
      days          = 30
      storage_class = "STANDARD_IA"
    }

    transition {
      days          = 90
      storage_class = "GLACIER"
    }

    expiration {
      days = 365
    }
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "opensearch_snapshots" {
  count  = var.enable_snapshot_to_s3 ? 1 : 0
  bucket = aws_s3_bucket.opensearch_snapshots[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = local.kms_key_arn
    }
  }
}

resource "aws_s3_bucket_public_access_block" "opensearch_snapshots" {
  count  = var.enable_snapshot_to_s3 ? 1 : 0
  bucket = aws_s3_bucket.opensearch_snapshots[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# IAM role for snapshot repository
resource "aws_iam_role" "opensearch_snapshot" {
  count = var.enable_snapshot_to_s3 ? 1 : 0
  name  = "${var.domain_name}-opensearch-snapshot-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          Service = "es.amazonaws.com"
        }
        Action = "sts:AssumeRole"
      }
    ]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "opensearch_snapshot" {
  count = var.enable_snapshot_to_s3 ? 1 : 0
  name  = "${var.domain_name}-opensearch-snapshot-policy"
  role  = aws_iam_role.opensearch_snapshot[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:ListBucket"
        ]
        Resource = aws_s3_bucket.opensearch_snapshots[0].arn
      },
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject"
        ]
        Resource = "${aws_s3_bucket.opensearch_snapshots[0].arn}/*"
      }
    ]
  })
}

# ----------------------------------------------
# OpenSearch Domain
# ----------------------------------------------

resource "aws_opensearch_domain" "this" {
  domain_name    = var.domain_name
  engine_version = "OpenSearch_${var.engine_version}"

  cluster_config {
    instance_type          = var.instance_type
    instance_count         = var.instance_count
    zone_awareness_enabled = var.instance_count > 1

    dynamic "zone_awareness_config" {
      for_each = var.instance_count > 1 ? [1] : []
      content {
        availability_zone_count = min(var.instance_count, 3)
      }
    }

    # Dedicated master nodes (production only)
    dedicated_master_enabled = local.is_prod
    dedicated_master_type    = local.is_prod ? var.master_instance_type : null
    dedicated_master_count   = local.is_prod ? var.master_instance_count : null

    # Warm nodes (optional, for cost-effective storage of older indices)
    warm_enabled = var.enable_warm_nodes
    warm_type    = var.enable_warm_nodes ? var.warm_instance_type : null
    warm_count   = var.enable_warm_nodes ? var.warm_instance_count : null
  }

  ebs_options {
    ebs_enabled = true
    volume_type = var.ebs_volume_type
    volume_size = var.ebs_volume_size
    iops        = var.ebs_volume_type == "gp3" ? var.ebs_iops : null
    throughput  = var.ebs_volume_type == "gp3" ? var.ebs_throughput : null
  }

  encrypt_at_rest {
    enabled    = true
    kms_key_id = local.kms_key_arn
  }

  node_to_node_encryption {
    enabled = true
  }

  vpc_options {
    subnet_ids         = slice(var.subnet_ids, 0, min(length(var.subnet_ids), var.instance_count > 1 ? 3 : 1))
    security_group_ids = [aws_security_group.opensearch.id]
  }

  # Fine-grained access control
  advanced_security_options {
    enabled                        = true
    anonymous_auth_enabled         = false
    internal_user_database_enabled = true

    master_user_options {
      master_user_name     = var.master_user_name
      master_user_password = var.master_user_password
    }
  }

  domain_endpoint_options {
    enforce_https       = true
    tls_security_policy = "Policy-Min-TLS-1-2-PF-2023-10"

    custom_endpoint_enabled = var.custom_endpoint != ""
    custom_endpoint         = var.custom_endpoint != "" ? var.custom_endpoint : null
    custom_endpoint_certificate_arn = var.custom_endpoint_certificate_arn != "" ? var.custom_endpoint_certificate_arn : null
  }

  # Advanced options
  advanced_options = {
    "rest.action.multi.allow_explicit_index" = "true"
    "indices.fielddata.cache.size"           = "40"
    "indices.query.bool.max_clause_count"    = "1024"
    "override_main_response_version"         = "false"
  }

  # Slow log publishing to CloudWatch
  log_publishing_options {
    cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_index_slow.arn
    log_type                 = "INDEX_SLOW_LOGS"
    enabled                  = true
  }

  log_publishing_options {
    cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_search_slow.arn
    log_type                 = "SEARCH_SLOW_LOGS"
    enabled                  = true
  }

  log_publishing_options {
    cloudwatch_log_group_arn = aws_cloudwatch_log_group.opensearch_es_application.arn
    log_type                 = "ES_APPLICATION_LOGS"
    enabled                  = true
  }

  # Automated snapshots
  snapshot_options {
    automated_snapshot_start_hour = var.automated_snapshot_start_hour
  }

  # Access policy: allow access from the VPC
  access_policies = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Principal = {
          AWS = "*"
        }
        Action   = "es:*"
        Resource = "arn:aws:es:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:domain/${var.domain_name}/*"
      }
    ]
  })

  tags = merge(var.tags, {
    Name = var.domain_name
  })

  depends_on = [
    aws_iam_service_linked_role.opensearch,
    aws_cloudwatch_log_resource_policy.opensearch,
  ]

  lifecycle {
    prevent_destroy = false

    ignore_changes = [
      advanced_security_options[0].master_user_options,
    ]
  }
}

# ----------------------------------------------
# Auto-Tune (production only)
# ----------------------------------------------

resource "aws_opensearch_domain" "auto_tune" {
  count = 0 # Auto-Tune is configured within the domain resource above in newer providers

  # Placeholder: Auto-Tune is enabled via the AWS console or API post-creation
  # for fine-grained JVM and index tuning. The Terraform AWS provider supports
  # auto_tune_options within aws_opensearch_domain for provider >= 5.x.
}

# ----------------------------------------------
# CloudWatch Alarms
# ----------------------------------------------

resource "aws_cloudwatch_metric_alarm" "cluster_status_red" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.domain_name}-opensearch-cluster-red"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "ClusterStatus.red"
  namespace           = "AWS/ES"
  period              = 60
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "OpenSearch cluster status is RED"

  dimensions = {
    DomainName = var.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "cluster_status_yellow" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.domain_name}-opensearch-cluster-yellow"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 5
  metric_name         = "ClusterStatus.yellow"
  namespace           = "AWS/ES"
  period              = 60
  statistic           = "Maximum"
  threshold           = 1
  alarm_description   = "OpenSearch cluster status is YELLOW for 5+ minutes"

  dimensions = {
    DomainName = var.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "free_storage_low" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.domain_name}-opensearch-free-storage-low"
  comparison_operator = "LessThanOrEqualToThreshold"
  evaluation_periods  = 1
  metric_name         = "FreeStorageSpace"
  namespace           = "AWS/ES"
  period              = 300
  statistic           = "Minimum"
  threshold           = var.ebs_volume_size * 1024 * 0.2 # 20% of total in MB
  alarm_description   = "OpenSearch free storage is below 20%"

  dimensions = {
    DomainName = var.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "cpu_high" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.domain_name}-opensearch-cpu-high"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 3
  metric_name         = "CPUUtilization"
  namespace           = "AWS/ES"
  period              = 300
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "OpenSearch CPU utilization is above 80%"

  dimensions = {
    DomainName = var.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "jvm_memory_pressure" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.domain_name}-opensearch-jvm-memory-pressure"
  comparison_operator = "GreaterThanOrEqualToThreshold"
  evaluation_periods  = 3
  metric_name         = "JVMMemoryPressure"
  namespace           = "AWS/ES"
  period              = 300
  statistic           = "Maximum"
  threshold           = 85
  alarm_description   = "OpenSearch JVM memory pressure is above 85%"

  dimensions = {
    DomainName = var.domain_name
    ClientId   = data.aws_caller_identity.current.account_id
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}
