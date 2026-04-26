################################################################################
# RDS Aurora PostgreSQL Serverless v2 Module
# Marketing SaaS Platform - AWS Native Only
################################################################################

locals {
  cluster_identifier = "${var.name_prefix}-aurora-cluster"

  default_tags = {
    Module      = "rds_aurora"
    Engine      = "aurora-postgresql"
    Serverless  = "v2"
  }

  tags = merge(local.default_tags, var.tags)
}

################################################################################
# Data Sources
################################################################################

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

################################################################################
# DB Subnet Group
################################################################################

resource "aws_db_subnet_group" "this" {
  name        = "${var.name_prefix}-aurora-subnet-group"
  description = "Subnet group for ${var.name_prefix} Aurora PostgreSQL Serverless v2 cluster"
  subnet_ids  = var.database_subnet_ids

  tags = merge(local.tags, {
    Name = "${var.name_prefix}-aurora-subnet-group"
  })
}

################################################################################
# Security Group
################################################################################

resource "aws_security_group" "this" {
  name        = "${var.name_prefix}-aurora-sg"
  description = "Security group for ${var.name_prefix} Aurora PostgreSQL Serverless v2 cluster"
  vpc_id      = var.vpc_id

  tags = merge(local.tags, {
    Name = "${var.name_prefix}-aurora-sg"
  })

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_security_group_rule" "postgresql_ingress" {
  type              = "ingress"
  from_port         = 5432
  to_port           = 5432
  protocol          = "tcp"
  cidr_blocks       = var.allowed_cidr_blocks
  security_group_id = aws_security_group.this.id
  description       = "Allow PostgreSQL access from specified CIDR blocks"
}

resource "aws_security_group_rule" "egress" {
  type              = "egress"
  from_port         = 0
  to_port           = 0
  protocol          = "-1"
  cidr_blocks       = ["0.0.0.0/0"]
  security_group_id = aws_security_group.this.id
  description       = "Allow all outbound traffic"
}

################################################################################
# Cluster Parameter Group
################################################################################

resource "aws_rds_cluster_parameter_group" "this" {
  name        = "${var.name_prefix}-aurora-pg15-params"
  family      = "aurora-postgresql15"
  description = "Cluster parameter group for ${var.name_prefix} Aurora PostgreSQL 15 Serverless v2"

  # PostgreSQL 15 Performance Optimizations for Marketing SaaS Platform

  # Connection and Memory Settings
  parameter {
    name  = "shared_preload_libraries"
    value = "pg_stat_statements,auto_explain"
  }

  # Query Performance Tracking
  parameter {
    name  = "pg_stat_statements.track"
    value = "all"
  }

  parameter {
    name  = "pg_stat_statements.max"
    value = "10000"
  }

  # Auto Explain for Slow Query Analysis
  parameter {
    name  = "auto_explain.log_min_duration"
    value = "1000"  # Log queries taking more than 1 second
  }

  parameter {
    name  = "auto_explain.log_analyze"
    value = "1"
  }

  # Logging Settings
  parameter {
    name  = "log_statement"
    value = "ddl"
  }

  parameter {
    name  = "log_min_duration_statement"
    value = "1000"  # Log queries taking more than 1 second
  }

  parameter {
    name  = "log_connections"
    value = "1"
  }

  parameter {
    name  = "log_disconnections"
    value = "1"
  }

  parameter {
    name  = "log_lock_waits"
    value = "1"
  }

  parameter {
    name  = "log_temp_files"
    value = "0"  # Log all temporary files
  }

  # Vacuum and Autovacuum Settings
  parameter {
    name  = "autovacuum"
    value = "1"
  }

  parameter {
    name  = "autovacuum_vacuum_scale_factor"
    value = "0.05"  # More aggressive for high-write workloads
  }

  parameter {
    name  = "autovacuum_analyze_scale_factor"
    value = "0.025"
  }

  parameter {
    name  = "autovacuum_vacuum_cost_limit"
    value = "1000"
  }

  # Query Planner Optimizations
  parameter {
    name  = "random_page_cost"
    value = "1.1"  # Optimized for SSD storage
  }

  parameter {
    name  = "effective_io_concurrency"
    value = "200"  # Optimized for SSD storage
  }

  # Parallel Query Settings
  parameter {
    name  = "max_parallel_workers_per_gather"
    value = "4"
  }

  parameter {
    name  = "max_parallel_maintenance_workers"
    value = "4"
  }

  # Timezone
  parameter {
    name  = "timezone"
    value = "UTC"
  }

  # SSL Configuration
  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot"
  }

  tags = merge(local.tags, {
    Name = "${var.name_prefix}-aurora-pg15-params"
  })

  lifecycle {
    create_before_destroy = true
  }
}

################################################################################
# IAM Role for Enhanced Monitoring
################################################################################

resource "aws_iam_role" "rds_enhanced_monitoring" {
  name = "${var.name_prefix}-aurora-monitoring-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = "monitoring.rds.amazonaws.com"
        }
      }
    ]
  })

  tags = local.tags
}

resource "aws_iam_role_policy_attachment" "rds_enhanced_monitoring" {
  role       = aws_iam_role.rds_enhanced_monitoring.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
}

################################################################################
# Aurora PostgreSQL Serverless v2 Cluster
################################################################################

resource "aws_rds_cluster" "this" {
  cluster_identifier = local.cluster_identifier

  # Engine Configuration
  engine         = "aurora-postgresql"
  engine_mode    = "provisioned"
  engine_version = var.engine_version

  # Serverless v2 Scaling Configuration
  serverlessv2_scaling_configuration {
    min_capacity = var.serverless_min_acu
    max_capacity = var.serverless_max_acu
  }

  # Database Configuration
  database_name   = var.database_name
  master_username = var.master_username
  manage_master_user_password = true  # AWS Secrets Manager managed password

  # Network Configuration
  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.this.id]
  port                   = 5432

  # Parameter Group
  db_cluster_parameter_group_name = aws_rds_cluster_parameter_group.this.name

  # Encryption
  storage_encrypted = true
  kms_key_id        = var.kms_key_arn

  # IAM Authentication
  iam_database_authentication_enabled = true

  # Backup Configuration
  backup_retention_period   = var.backup_retention
  preferred_backup_window   = "03:00-04:00"
  copy_tags_to_snapshot     = true
  skip_final_snapshot       = false
  final_snapshot_identifier = "${local.cluster_identifier}-final-snapshot"

  # Maintenance
  preferred_maintenance_window    = "sun:04:00-sun:05:00"
  apply_immediately               = false
  allow_major_version_upgrade     = false
  auto_minor_version_upgrade      = true

  # Protection
  deletion_protection = var.deletion_protection

  # Logging
  enabled_cloudwatch_logs_exports = ["postgresql"]

  tags = merge(local.tags, {
    Name = local.cluster_identifier
  })

  depends_on = [
    aws_iam_role_policy_attachment.rds_enhanced_monitoring
  ]

  lifecycle {
    ignore_changes = [
      availability_zones,
    ]
  }
}

################################################################################
# Aurora Serverless v2 Instance
################################################################################

resource "aws_rds_cluster_instance" "this" {
  count = var.instance_count

  identifier         = "${local.cluster_identifier}-instance-${count.index + 1}"
  cluster_identifier = aws_rds_cluster.this.id

  # Instance Configuration
  instance_class = "db.serverless"
  engine         = aws_rds_cluster.this.engine
  engine_version = aws_rds_cluster.this.engine_version

  # Performance Insights
  performance_insights_enabled          = var.enable_performance_insights
  performance_insights_kms_key_id       = var.enable_performance_insights ? var.kms_key_arn : null
  performance_insights_retention_period = var.enable_performance_insights ? 7 : null

  # Enhanced Monitoring
  monitoring_interval = 60
  monitoring_role_arn = aws_iam_role.rds_enhanced_monitoring.arn

  # Maintenance
  auto_minor_version_upgrade = true
  apply_immediately          = false

  # Public Access
  publicly_accessible = false

  tags = merge(local.tags, {
    Name = "${local.cluster_identifier}-instance-${count.index + 1}"
  })
}

################################################################################
# CloudWatch Alarms
################################################################################

resource "aws_cloudwatch_metric_alarm" "cpu_utilization" {
  alarm_name          = "${local.cluster_identifier}-cpu-utilization"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "CPUUtilization"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "Aurora PostgreSQL cluster CPU utilization exceeds 80%"

  dimensions = {
    DBClusterIdentifier = aws_rds_cluster.this.cluster_identifier
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "serverless_capacity" {
  alarm_name          = "${local.cluster_identifier}-serverless-capacity"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "ServerlessDatabaseCapacity"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = var.serverless_max_acu * 0.8
  alarm_description   = "Aurora Serverless v2 capacity approaching maximum"

  dimensions = {
    DBClusterIdentifier = aws_rds_cluster.this.cluster_identifier
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "freeable_memory" {
  alarm_name          = "${local.cluster_identifier}-freeable-memory"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 3
  metric_name         = "FreeableMemory"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 256000000  # 256 MB in bytes
  alarm_description   = "Aurora PostgreSQL freeable memory is below 256MB"

  dimensions = {
    DBClusterIdentifier = aws_rds_cluster.this.cluster_identifier
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "database_connections" {
  alarm_name          = "${local.cluster_identifier}-database-connections"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 3
  metric_name         = "DatabaseConnections"
  namespace           = "AWS/RDS"
  period              = 300
  statistic           = "Average"
  threshold           = 100
  alarm_description   = "Aurora PostgreSQL database connections exceed threshold"

  dimensions = {
    DBClusterIdentifier = aws_rds_cluster.this.cluster_identifier
  }

  tags = local.tags
}
