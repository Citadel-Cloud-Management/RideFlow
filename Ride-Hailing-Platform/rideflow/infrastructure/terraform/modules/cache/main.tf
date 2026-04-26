# ===========================================
# RideFlow Cache Module (AWS ElastiCache Redis)
# ===========================================

resource "aws_elasticache_replication_group" "main" {
  replication_group_id = "${var.resource_prefix}-redis"
  description          = "Redis cluster for RideFlow"
  node_type            = var.elasticache_node_type
  num_cache_clusters   = var.elasticache_num_cache_nodes
  port                 = 6379

  engine               = "redis"
  engine_version       = var.redis_engine_version
  parameter_group_name = aws_elasticache_parameter_group.main.name

  subnet_group_name    = "${var.resource_prefix}-cache-subnet-group"
  security_group_ids   = [var.cache_security_group_id]

  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  auth_token                 = random_password.redis_auth.result

  automatic_failover_enabled = var.elasticache_num_cache_nodes > 1
  multi_az_enabled           = var.environment == "prod"

  snapshot_retention_limit = var.environment == "prod" ? 7 : 1
  snapshot_window          = "02:00-03:00"
  maintenance_window       = "sun:03:00-sun:04:00"

  tags = var.tags
}

resource "aws_elasticache_parameter_group" "main" {
  name   = "${var.resource_prefix}-redis-params"
  family = var.redis_family

  parameter {
    name  = "maxmemory-policy"
    value = "allkeys-lru"
  }

  tags = var.tags
}

resource "random_password" "redis_auth" {
  length           = 32
  special          = true
  override_special = "!#$%&()*+,-.:;<=>?[]^_{|}~"
}

resource "aws_secretsmanager_secret" "redis_connection" {
  name = "${var.resource_prefix}/redis-connection-string"
  tags = var.tags
}

resource "aws_secretsmanager_secret_version" "redis_connection" {
  secret_id = aws_secretsmanager_secret.redis_connection.id
  secret_string = jsonencode({
    host = aws_elasticache_replication_group.main.primary_endpoint_address
    port = 6379
    auth = random_password.redis_auth.result
  })
}
