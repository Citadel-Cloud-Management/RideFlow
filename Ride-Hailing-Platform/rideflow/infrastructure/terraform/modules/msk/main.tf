# ===========================================
# RideFlow MSK Module (Amazon Managed Streaming for Apache Kafka)
# ===========================================

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# ----------------------------------------------
# KMS Key for MSK Encryption at Rest
# ----------------------------------------------

resource "aws_kms_key" "msk" {
  count                   = var.create_kms_key ? 1 : 0
  description             = "Customer-managed KMS key for ${var.cluster_name} MSK encryption"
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
        Sid    = "AllowMSKToUseTheKey"
        Effect = "Allow"
        Principal = {
          Service = "kafka.amazonaws.com"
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
    Name = "${var.cluster_name}-msk-key"
  })
}

resource "aws_kms_alias" "msk" {
  count         = var.create_kms_key ? 1 : 0
  name          = "alias/${var.cluster_name}-msk"
  target_key_id = aws_kms_key.msk[0].key_id
}

locals {
  kms_key_arn = var.create_kms_key ? aws_kms_key.msk[0].arn : var.kms_key_arn
  is_prod     = var.environment == "prod" || var.environment == "production"
}

# ----------------------------------------------
# Security Group
# ----------------------------------------------

resource "aws_security_group" "msk" {
  name_prefix = "${var.cluster_name}-msk-"
  description = "Security group for ${var.cluster_name} MSK cluster"
  vpc_id      = var.vpc_id

  # Plaintext Kafka (internal fallback)
  ingress {
    description     = "Kafka plaintext from EKS nodes"
    from_port       = 9092
    to_port         = 9092
    protocol        = "tcp"
    security_groups = [var.eks_security_group_id]
  }

  # TLS Kafka
  ingress {
    description     = "Kafka TLS from EKS nodes"
    from_port       = 9094
    to_port         = 9094
    protocol        = "tcp"
    security_groups = [var.eks_security_group_id]
  }

  # SASL/SCRAM Kafka
  ingress {
    description     = "Kafka SASL/SCRAM from EKS nodes"
    from_port       = 9096
    to_port         = 9096
    protocol        = "tcp"
    security_groups = [var.eks_security_group_id]
  }

  # ZooKeeper
  ingress {
    description     = "ZooKeeper from EKS nodes"
    from_port       = 2181
    to_port         = 2181
    protocol        = "tcp"
    security_groups = [var.eks_security_group_id]
  }

  # Inter-broker communication
  ingress {
    description = "Inter-broker replication"
    from_port   = 9092
    to_port     = 9096
    protocol    = "tcp"
    self        = true
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = merge(var.tags, {
    Name = "${var.cluster_name}-msk"
  })

  lifecycle {
    create_before_destroy = true
  }
}

# ----------------------------------------------
# MSK Configuration
# ----------------------------------------------

resource "aws_msk_configuration" "this" {
  name              = "${var.cluster_name}-config"
  kafka_versions    = [var.kafka_version]
  description       = "MSK configuration for ${var.cluster_name} (${var.environment})"

  server_properties = <<-PROPERTIES
    auto.create.topics.enable=false
    default.replication.factor=3
    min.insync.replicas=2
    num.partitions=6
    num.replica.fetchers=2
    replica.lag.time.max.ms=30000
    log.retention.hours=${var.default_log_retention_hours}
    log.retention.check.interval.ms=300000
    log.segment.bytes=1073741824
    log.cleanup.policy=delete
    unclean.leader.election.enable=false
    message.max.bytes=10485760
    compression.type=producer
    group.initial.rebalance.delay.ms=3000
    offsets.topic.replication.factor=3
    transaction.state.log.replication.factor=3
    transaction.state.log.min.isr=2
  PROPERTIES

  lifecycle {
    create_before_destroy = true
  }
}

# ----------------------------------------------
# CloudWatch Log Group for Broker Logs
# ----------------------------------------------

resource "aws_cloudwatch_log_group" "msk_broker" {
  name              = "/aws/msk/${var.cluster_name}/broker-logs"
  retention_in_days = local.is_prod ? 90 : 14

  tags = merge(var.tags, {
    Name = "${var.cluster_name}-msk-broker-logs"
  })
}

# ----------------------------------------------
# S3 Bucket for Broker Logs (production)
# ----------------------------------------------

resource "aws_s3_bucket" "msk_logs" {
  count  = local.is_prod ? 1 : 0
  bucket = "${var.cluster_name}-msk-broker-logs-${data.aws_caller_identity.current.account_id}"

  tags = merge(var.tags, {
    Name = "${var.cluster_name}-msk-broker-logs"
  })
}

resource "aws_s3_bucket_lifecycle_configuration" "msk_logs" {
  count  = local.is_prod ? 1 : 0
  bucket = aws_s3_bucket.msk_logs[0].id

  rule {
    id     = "archive-old-logs"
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

resource "aws_s3_bucket_server_side_encryption_configuration" "msk_logs" {
  count  = local.is_prod ? 1 : 0
  bucket = aws_s3_bucket.msk_logs[0].id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = local.kms_key_arn
    }
  }
}

resource "aws_s3_bucket_public_access_block" "msk_logs" {
  count  = local.is_prod ? 1 : 0
  bucket = aws_s3_bucket.msk_logs[0].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ----------------------------------------------
# SASL/SCRAM Secret for Authentication
# ----------------------------------------------

resource "aws_secretsmanager_secret" "msk_sasl" {
  name        = "AmazonMSK_${var.cluster_name}_sasl_scram"
  description = "SASL/SCRAM credentials for ${var.cluster_name} MSK cluster"
  kms_key_id  = local.kms_key_arn

  tags = merge(var.tags, {
    Name = "${var.cluster_name}-msk-sasl"
  })
}

resource "aws_secretsmanager_secret_version" "msk_sasl" {
  secret_id = aws_secretsmanager_secret.msk_sasl.id
  secret_string = jsonencode({
    username = var.sasl_scram_username
    password = var.sasl_scram_password
  })
}

resource "aws_msk_scram_secret_association" "this" {
  cluster_arn     = aws_msk_cluster.this.arn
  secret_arn_list = [aws_secretsmanager_secret.msk_sasl.arn]

  depends_on = [aws_secretsmanager_secret_version.msk_sasl]
}

# ----------------------------------------------
# MSK Cluster
# ----------------------------------------------

resource "aws_msk_cluster" "this" {
  cluster_name           = var.cluster_name
  kafka_version          = var.kafka_version
  number_of_broker_nodes = var.broker_count

  broker_node_group_info {
    instance_type   = var.instance_type
    client_subnets  = var.subnet_ids
    security_groups = [aws_security_group.msk.id]

    storage_info {
      ebs_storage_info {
        volume_size = var.ebs_volume_size

        provisioned_throughput {
          enabled           = local.is_prod
          volume_throughput  = local.is_prod ? 250 : null
        }
      }
    }

    connectivity_info {
      public_access {
        type = "DISABLED"
      }
    }
  }

  configuration_info {
    arn      = aws_msk_configuration.this.arn
    revision = aws_msk_configuration.this.latest_revision
  }

  encryption_info {
    encryption_at_rest_kms_key_arn = local.kms_key_arn

    encryption_in_transit {
      client_broker = "TLS"
      in_cluster    = true
    }
  }

  client_authentication {
    sasl {
      scram = true
    }

    unauthenticated = false
  }

  logging_info {
    broker_logs {
      cloudwatch_logs {
        enabled   = true
        log_group = aws_cloudwatch_log_group.msk_broker.name
      }

      s3_logs {
        enabled = local.is_prod
        bucket  = local.is_prod ? aws_s3_bucket.msk_logs[0].id : null
        prefix  = local.is_prod ? "broker-logs" : null
      }
    }
  }

  enhanced_monitoring = local.is_prod ? "PER_TOPIC_PER_BROKER" : "DEFAULT"

  open_monitoring {
    prometheus {
      jmx_exporter {
        enabled_in_broker = local.is_prod
      }
      node_exporter {
        enabled_in_broker = local.is_prod
      }
    }
  }

  tags = merge(var.tags, {
    Name = var.cluster_name
  })

  lifecycle {
    ignore_changes = [
      broker_node_group_info[0].storage_info[0].ebs_storage_info[0].volume_size,
    ]
  }
}

# ----------------------------------------------
# MSK Cluster Storage Autoscaling
# ----------------------------------------------

resource "aws_appautoscaling_target" "msk_storage" {
  count              = var.enable_storage_autoscaling ? 1 : 0
  max_capacity       = var.ebs_volume_max_size
  min_capacity       = 1
  resource_id        = aws_msk_cluster.this.arn
  scalable_dimension = "kafka:broker-storage:VolumeSize"
  service_namespace  = "kafka"
}

resource "aws_appautoscaling_policy" "msk_storage" {
  count              = var.enable_storage_autoscaling ? 1 : 0
  name               = "${var.cluster_name}-msk-storage-scaling"
  policy_type        = "TargetTrackingScaling"
  resource_id        = aws_appautoscaling_target.msk_storage[0].resource_id
  scalable_dimension = aws_appautoscaling_target.msk_storage[0].scalable_dimension
  service_namespace  = aws_appautoscaling_target.msk_storage[0].service_namespace

  target_tracking_scaling_policy_configuration {
    predefined_metric_specification {
      predefined_metric_type = "KafkaBrokerStorageUtilization"
    }
    target_value = var.storage_autoscaling_target_percentage
  }
}

# ----------------------------------------------
# CloudWatch Alarms
# ----------------------------------------------

resource "aws_cloudwatch_metric_alarm" "msk_cpu_high" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.cluster_name}-msk-cpu-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "CpuUser"
  namespace           = "AWS/Kafka"
  period              = 300
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "MSK broker CPU utilization is above 80%"

  dimensions = {
    "Cluster Name" = var.cluster_name
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "msk_disk_usage" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.cluster_name}-msk-disk-usage-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "KafkaDataLogsDiskUsed"
  namespace           = "AWS/Kafka"
  period              = 300
  statistic           = "Average"
  threshold           = 85
  alarm_description   = "MSK broker disk usage is above 85%"

  dimensions = {
    "Cluster Name" = var.cluster_name
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "msk_under_replicated" {
  count               = local.is_prod ? 1 : 0
  alarm_name          = "${var.cluster_name}-msk-under-replicated-partitions"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "UnderReplicatedPartitions"
  namespace           = "AWS/Kafka"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  alarm_description   = "MSK cluster has under-replicated partitions"

  dimensions = {
    "Cluster Name" = var.cluster_name
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = var.tags
}
