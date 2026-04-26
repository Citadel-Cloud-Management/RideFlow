# ===========================================
# Cache Module Outputs (AWS ElastiCache)
# ===========================================

output "elasticache_endpoint" {
  description = "ElastiCache Redis endpoint"
  value       = aws_elasticache_replication_group.main.primary_endpoint_address
}

output "elasticache_port" {
  description = "ElastiCache Redis port"
  value       = 6379
}

output "elasticache_connection_string" {
  description = "ElastiCache Redis connection string"
  value       = "rediss://:${random_password.redis_auth.result}@${aws_elasticache_replication_group.main.primary_endpoint_address}:6379"
  sensitive   = true
}

output "elasticache_id" {
  description = "ElastiCache replication group ID"
  value       = aws_elasticache_replication_group.main.id
}
