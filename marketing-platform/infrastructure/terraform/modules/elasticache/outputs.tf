#------------------------------------------------------------------------------
# ElastiCache Redis Module - Outputs
# Marketing SaaS Platform
#------------------------------------------------------------------------------

#------------------------------------------------------------------------------
# Cluster Identification
#------------------------------------------------------------------------------

output "cluster_id" {
  description = "ID of the ElastiCache replication group"
  value       = aws_elasticache_replication_group.redis.id
}

output "replication_group_id" {
  description = "ID of the ElastiCache replication group (alias for cluster_id)"
  value       = aws_elasticache_replication_group.redis.replication_group_id
}

output "replication_group_arn" {
  description = "ARN of the ElastiCache replication group"
  value       = aws_elasticache_replication_group.redis.arn
}

#------------------------------------------------------------------------------
# Endpoints
#------------------------------------------------------------------------------

output "primary_endpoint" {
  description = "Primary endpoint address for the Redis cluster (for writes)"
  value       = aws_elasticache_replication_group.redis.primary_endpoint_address
}

output "reader_endpoint" {
  description = "Reader endpoint address for the Redis cluster (for reads)"
  value       = aws_elasticache_replication_group.redis.reader_endpoint_address
}

output "configuration_endpoint" {
  description = "Configuration endpoint address (for cluster mode enabled)"
  value       = try(aws_elasticache_replication_group.redis.configuration_endpoint_address, null)
}

output "port" {
  description = "Port number for Redis connections"
  value       = 6379
}

#------------------------------------------------------------------------------
# Connection Information
#------------------------------------------------------------------------------

output "connection_url" {
  description = "Redis connection URL for primary endpoint (without auth)"
  value       = "redis://${aws_elasticache_replication_group.redis.primary_endpoint_address}:6379"
}

output "connection_url_tls" {
  description = "Redis connection URL with TLS for primary endpoint (without auth)"
  value       = var.transit_encryption ? "rediss://${aws_elasticache_replication_group.redis.primary_endpoint_address}:6379" : null
}

output "reader_connection_url" {
  description = "Redis connection URL for reader endpoint (without auth)"
  value       = "redis://${aws_elasticache_replication_group.redis.reader_endpoint_address}:6379"
}

output "reader_connection_url_tls" {
  description = "Redis connection URL with TLS for reader endpoint (without auth)"
  value       = var.transit_encryption ? "rediss://${aws_elasticache_replication_group.redis.reader_endpoint_address}:6379" : null
}

#------------------------------------------------------------------------------
# Security
#------------------------------------------------------------------------------

output "security_group_id" {
  description = "ID of the security group created for the Redis cluster"
  value       = aws_security_group.redis.id
}

output "security_group_arn" {
  description = "ARN of the security group created for the Redis cluster"
  value       = aws_security_group.redis.arn
}

output "auth_token" {
  description = "Auth token for Redis authentication (if generated)"
  value       = var.transit_encryption ? (var.auth_token != null ? var.auth_token : try(random_password.auth_token[0].result, null)) : null
  sensitive   = true
}

output "auth_token_enabled" {
  description = "Whether auth token authentication is enabled"
  value       = var.transit_encryption
}

output "at_rest_encryption_enabled" {
  description = "Whether at-rest encryption is enabled"
  value       = var.at_rest_encryption
}

output "transit_encryption_enabled" {
  description = "Whether transit encryption (TLS) is enabled"
  value       = var.transit_encryption
}

#------------------------------------------------------------------------------
# Networking
#------------------------------------------------------------------------------

output "subnet_group_name" {
  description = "Name of the ElastiCache subnet group"
  value       = aws_elasticache_subnet_group.redis.name
}

output "subnet_group_id" {
  description = "ID of the ElastiCache subnet group"
  value       = aws_elasticache_subnet_group.redis.id
}

#------------------------------------------------------------------------------
# Configuration
#------------------------------------------------------------------------------

output "parameter_group_name" {
  description = "Name of the ElastiCache parameter group"
  value       = aws_elasticache_parameter_group.redis.name
}

output "parameter_group_id" {
  description = "ID of the ElastiCache parameter group"
  value       = aws_elasticache_parameter_group.redis.id
}

output "engine_version" {
  description = "Redis engine version"
  value       = aws_elasticache_replication_group.redis.engine_version_actual
}

output "node_type" {
  description = "Node type of the Redis cluster"
  value       = var.node_type
}

output "num_cache_clusters" {
  description = "Number of cache clusters in the replication group"
  value       = var.num_cache_clusters
}

#------------------------------------------------------------------------------
# High Availability
#------------------------------------------------------------------------------

output "automatic_failover_enabled" {
  description = "Whether automatic failover is enabled"
  value       = aws_elasticache_replication_group.redis.automatic_failover_enabled
}

output "multi_az_enabled" {
  description = "Whether Multi-AZ is enabled"
  value       = aws_elasticache_replication_group.redis.multi_az_enabled
}

#------------------------------------------------------------------------------
# CloudWatch Alarms
#------------------------------------------------------------------------------

output "cloudwatch_alarm_cpu_arn" {
  description = "ARN of the CPU utilization CloudWatch alarm"
  value       = var.create_cloudwatch_alarms ? aws_cloudwatch_metric_alarm.redis_cpu[0].arn : null
}

output "cloudwatch_alarm_memory_arn" {
  description = "ARN of the memory utilization CloudWatch alarm"
  value       = var.create_cloudwatch_alarms ? aws_cloudwatch_metric_alarm.redis_memory[0].arn : null
}

output "cloudwatch_alarm_connections_arn" {
  description = "ARN of the connections CloudWatch alarm"
  value       = var.create_cloudwatch_alarms ? aws_cloudwatch_metric_alarm.redis_connections[0].arn : null
}

output "cloudwatch_alarm_evictions_arn" {
  description = "ARN of the evictions CloudWatch alarm"
  value       = var.create_cloudwatch_alarms ? aws_cloudwatch_metric_alarm.redis_evictions[0].arn : null
}

output "cloudwatch_alarm_replication_lag_arn" {
  description = "ARN of the replication lag CloudWatch alarm"
  value       = var.create_cloudwatch_alarms && var.num_cache_clusters > 1 ? aws_cloudwatch_metric_alarm.redis_replication_lag[0].arn : null
}

#------------------------------------------------------------------------------
# Formatted Outputs for Application Configuration
#------------------------------------------------------------------------------

output "redis_config" {
  description = "Complete Redis configuration object for application use"
  value = {
    host              = aws_elasticache_replication_group.redis.primary_endpoint_address
    reader_host       = aws_elasticache_replication_group.redis.reader_endpoint_address
    port              = 6379
    tls_enabled       = var.transit_encryption
    auth_enabled      = var.transit_encryption
    cluster_id        = aws_elasticache_replication_group.redis.id
    security_group_id = aws_security_group.redis.id
  }
  sensitive = false
}
