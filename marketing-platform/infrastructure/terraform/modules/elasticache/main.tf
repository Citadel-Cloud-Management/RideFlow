#------------------------------------------------------------------------------
# ElastiCache Redis Module - Marketing SaaS Platform
# AWS-native ElastiCache Redis cluster with encryption and high availability
#------------------------------------------------------------------------------

#------------------------------------------------------------------------------
# Data Sources
#------------------------------------------------------------------------------

data "aws_vpc" "selected" {
  id = var.vpc_id
}

#------------------------------------------------------------------------------
# Security Group for ElastiCache Redis
#------------------------------------------------------------------------------

resource "aws_security_group" "redis" {
  name_prefix = "${var.name_prefix}-redis-"
  description = "Security group for ElastiCache Redis cluster"
  vpc_id      = var.vpc_id

  tags = merge(
    var.tags,
    {
      Name = "${var.name_prefix}-redis-sg"
    }
  )

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_security_group_rule" "redis_ingress" {
  type              = "ingress"
  from_port         = 6379
  to_port           = 6379
  protocol          = "tcp"
  cidr_blocks       = var.allowed_cidr_blocks
  security_group_id = aws_security_group.redis.id
  description       = "Allow Redis traffic from specified CIDR blocks"
}

resource "aws_security_group_rule" "redis_egress" {
  type              = "egress"
  from_port         = 0
  to_port           = 0
  protocol          = "-1"
  cidr_blocks       = ["0.0.0.0/0"]
  security_group_id = aws_security_group.redis.id
  description       = "Allow all outbound traffic"
}

#------------------------------------------------------------------------------
# ElastiCache Subnet Group
#------------------------------------------------------------------------------

resource "aws_elasticache_subnet_group" "redis" {
  name        = "${var.name_prefix}-redis-subnet-group"
  description = "Subnet group for ElastiCache Redis cluster"
  subnet_ids  = var.cache_subnet_ids

  tags = merge(
    var.tags,
    {
      Name = "${var.name_prefix}-redis-subnet-group"
    }
  )
}

#------------------------------------------------------------------------------
# ElastiCache Parameter Group with Redis 7.0 Optimizations
#------------------------------------------------------------------------------

resource "aws_elasticache_parameter_group" "redis" {
  name        = "${var.name_prefix}-redis-params"
  family      = "redis7"
  description = "Custom parameter group for Redis 7.0 with optimizations for marketing platform"

  # Memory Management Optimizations
  parameter {
    name  = "maxmemory-policy"
    value = "volatile-lru"
  }

  # Enable Active Defragmentation for better memory utilization
  parameter {
    name  = "activedefrag"
    value = "yes"
  }

  # Optimize for high throughput workloads
  parameter {
    name  = "tcp-keepalive"
    value = "300"
  }

  # Connection timeout optimization
  parameter {
    name  = "timeout"
    value = "0"
  }

  # Enable lazy freeing for better performance during deletions
  parameter {
    name  = "lazyfree-lazy-eviction"
    value = "yes"
  }

  parameter {
    name  = "lazyfree-lazy-expire"
    value = "yes"
  }

  parameter {
    name  = "lazyfree-lazy-server-del"
    value = "yes"
  }

  # Notify keyspace events for cache invalidation patterns
  parameter {
    name  = "notify-keyspace-events"
    value = "Ex"
  }

  # Optimize append-only file settings
  parameter {
    name  = "appendonly"
    value = "no"
  }

  # Client output buffer limits for pub/sub
  parameter {
    name  = "client-output-buffer-limit-pubsub-hard-limit"
    value = "33554432"
  }

  parameter {
    name  = "client-output-buffer-limit-pubsub-soft-limit"
    value = "8388608"
  }

  parameter {
    name  = "client-output-buffer-limit-pubsub-soft-seconds"
    value = "60"
  }

  tags = merge(
    var.tags,
    {
      Name = "${var.name_prefix}-redis-params"
    }
  )

  lifecycle {
    create_before_destroy = true
  }
}

#------------------------------------------------------------------------------
# Random Password for Auth Token (if not provided)
#------------------------------------------------------------------------------

resource "random_password" "auth_token" {
  count   = var.transit_encryption && var.auth_token == null ? 1 : 0
  length  = 32
  special = false
}

#------------------------------------------------------------------------------
# ElastiCache Replication Group (Redis Cluster)
#------------------------------------------------------------------------------

resource "aws_elasticache_replication_group" "redis" {
  replication_group_id = "${var.name_prefix}-redis"
  description          = "ElastiCache Redis replication group for marketing platform"

  # Engine Configuration
  engine               = "redis"
  engine_version       = var.engine_version
  node_type            = var.node_type
  num_cache_clusters   = var.num_cache_clusters
  port                 = 6379
  parameter_group_name = aws_elasticache_parameter_group.redis.name

  # Network Configuration
  subnet_group_name  = aws_elasticache_subnet_group.redis.name
  security_group_ids = [aws_security_group.redis.id]

  # High Availability
  automatic_failover_enabled = var.automatic_failover && var.num_cache_clusters > 1
  multi_az_enabled           = var.automatic_failover && var.num_cache_clusters > 1

  # Encryption at Rest
  at_rest_encryption_enabled = var.at_rest_encryption
  kms_key_id                 = var.at_rest_encryption ? var.kms_key_arn : null

  # Encryption in Transit
  transit_encryption_enabled = var.transit_encryption
  auth_token                 = var.transit_encryption ? (var.auth_token != null ? var.auth_token : random_password.auth_token[0].result) : null

  # Maintenance Window
  maintenance_window       = var.maintenance_window
  snapshot_window          = var.snapshot_window
  snapshot_retention_limit = var.snapshot_retention_limit

  # Auto Minor Version Upgrade
  auto_minor_version_upgrade = var.auto_minor_version_upgrade

  # Apply changes immediately for non-production or during maintenance
  apply_immediately = var.apply_immediately

  # Notification Configuration
  notification_topic_arn = var.notification_topic_arn

  # Log Delivery Configuration
  dynamic "log_delivery_configuration" {
    for_each = var.slow_log_destination != null ? [1] : []
    content {
      destination      = var.slow_log_destination
      destination_type = var.slow_log_destination_type
      log_format       = var.slow_log_format
      log_type         = "slow-log"
    }
  }

  dynamic "log_delivery_configuration" {
    for_each = var.engine_log_destination != null ? [1] : []
    content {
      destination      = var.engine_log_destination
      destination_type = var.engine_log_destination_type
      log_format       = var.engine_log_format
      log_type         = "engine-log"
    }
  }

  tags = merge(
    var.tags,
    {
      Name        = "${var.name_prefix}-redis"
      Environment = lookup(var.tags, "Environment", "production")
      Service     = "marketing-platform"
      Component   = "cache"
    }
  )

  lifecycle {
    ignore_changes = [
      num_cache_clusters
    ]
  }
}

#------------------------------------------------------------------------------
# CloudWatch Alarms for Redis Monitoring
#------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "redis_cpu" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-redis-cpu-utilization"
  alarm_description   = "Redis cluster CPU utilization is too high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/ElastiCache"
  period              = 300
  statistic           = "Average"
  threshold           = var.cpu_alarm_threshold

  dimensions = {
    CacheClusterId = aws_elasticache_replication_group.redis.id
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.ok_actions

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_memory" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-redis-memory-utilization"
  alarm_description   = "Redis cluster memory utilization is too high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "DatabaseMemoryUsagePercentage"
  namespace           = "AWS/ElastiCache"
  period              = 300
  statistic           = "Average"
  threshold           = var.memory_alarm_threshold

  dimensions = {
    CacheClusterId = aws_elasticache_replication_group.redis.id
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.ok_actions

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_connections" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-redis-connections"
  alarm_description   = "Redis cluster connection count is too high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CurrConnections"
  namespace           = "AWS/ElastiCache"
  period              = 300
  statistic           = "Average"
  threshold           = var.connections_alarm_threshold

  dimensions = {
    CacheClusterId = aws_elasticache_replication_group.redis.id
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.ok_actions

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_evictions" {
  count = var.create_cloudwatch_alarms ? 1 : 0

  alarm_name          = "${var.name_prefix}-redis-evictions"
  alarm_description   = "Redis cluster is evicting keys due to memory pressure"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "Evictions"
  namespace           = "AWS/ElastiCache"
  period              = 300
  statistic           = "Sum"
  threshold           = var.evictions_alarm_threshold

  dimensions = {
    CacheClusterId = aws_elasticache_replication_group.redis.id
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.ok_actions

  tags = var.tags
}

resource "aws_cloudwatch_metric_alarm" "redis_replication_lag" {
  count = var.create_cloudwatch_alarms && var.num_cache_clusters > 1 ? 1 : 0

  alarm_name          = "${var.name_prefix}-redis-replication-lag"
  alarm_description   = "Redis replication lag is too high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "ReplicationLag"
  namespace           = "AWS/ElastiCache"
  period              = 300
  statistic           = "Average"
  threshold           = var.replication_lag_alarm_threshold

  dimensions = {
    CacheClusterId = aws_elasticache_replication_group.redis.id
  }

  alarm_actions = var.alarm_actions
  ok_actions    = var.ok_actions

  tags = var.tags
}
