# ===========================================
# Database Module Outputs (AWS RDS + DocumentDB)
# ===========================================

output "rds_endpoint" {
  description = "RDS PostgreSQL endpoint"
  value       = aws_db_instance.postgres.endpoint
}

output "rds_connection_string" {
  description = "RDS PostgreSQL connection string"
  value       = "postgresql://${var.postgres_admin_login}:${random_password.postgres.result}@${aws_db_instance.postgres.endpoint}:5432/rideflow?sslmode=require"
  sensitive   = true
}

output "rds_instance_id" {
  description = "RDS instance ID"
  value       = aws_db_instance.postgres.id
}

output "documentdb_endpoint" {
  description = "DocumentDB cluster endpoint"
  value       = aws_docdb_cluster.main.endpoint
}

output "documentdb_connection_string" {
  description = "DocumentDB connection string"
  value       = "mongodb://rideflow_admin:${random_password.documentdb.result}@${aws_docdb_cluster.main.endpoint}:27017/?tls=true&retryWrites=false"
  sensitive   = true
}

output "documentdb_cluster_id" {
  description = "DocumentDB cluster ID"
  value       = aws_docdb_cluster.main.id
}
