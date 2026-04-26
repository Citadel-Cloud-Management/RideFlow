################################################################################
# RDS Aurora PostgreSQL Serverless v2 Module - Outputs
# Marketing SaaS Platform - AWS Native Only
################################################################################

output "cluster_id" {
  description = "The Aurora cluster identifier"
  value       = aws_rds_cluster.this.id
}

output "cluster_arn" {
  description = "The ARN of the Aurora cluster"
  value       = aws_rds_cluster.this.arn
}

output "cluster_endpoint" {
  description = "The cluster writer endpoint for the Aurora cluster"
  value       = aws_rds_cluster.this.endpoint
}

output "cluster_reader_endpoint" {
  description = "The cluster reader endpoint for the Aurora cluster"
  value       = aws_rds_cluster.this.reader_endpoint
}

output "database_name" {
  description = "The name of the default database"
  value       = aws_rds_cluster.this.database_name
}

output "master_username" {
  description = "The master username for the Aurora cluster"
  value       = aws_rds_cluster.this.master_username
}

output "security_group_id" {
  description = "The ID of the security group for the Aurora cluster"
  value       = aws_security_group.this.id
}

################################################################################
# Additional Useful Outputs
################################################################################

output "cluster_resource_id" {
  description = "The cluster resource ID for IAM authentication"
  value       = aws_rds_cluster.this.cluster_resource_id
}

output "cluster_port" {
  description = "The port number on which the cluster accepts connections"
  value       = aws_rds_cluster.this.port
}

output "db_subnet_group_name" {
  description = "The name of the DB subnet group"
  value       = aws_db_subnet_group.this.name
}

output "cluster_parameter_group_name" {
  description = "The name of the cluster parameter group"
  value       = aws_rds_cluster_parameter_group.this.name
}

output "master_user_secret_arn" {
  description = "The ARN of the AWS Secrets Manager secret containing the master password"
  value       = aws_rds_cluster.this.master_user_secret[0].secret_arn
}

output "instance_identifiers" {
  description = "List of Aurora instance identifiers"
  value       = aws_rds_cluster_instance.this[*].identifier
}

output "instance_endpoints" {
  description = "List of Aurora instance endpoints"
  value       = aws_rds_cluster_instance.this[*].endpoint
}

output "monitoring_role_arn" {
  description = "The ARN of the IAM role used for enhanced monitoring"
  value       = aws_iam_role.rds_enhanced_monitoring.arn
}

output "cloudwatch_log_group" {
  description = "The CloudWatch log group name for PostgreSQL logs"
  value       = "/aws/rds/cluster/${aws_rds_cluster.this.cluster_identifier}/postgresql"
}

output "iam_auth_connection_string" {
  description = "Connection string template for IAM authentication (replace TOKEN with IAM auth token)"
  value       = "postgresql://${aws_rds_cluster.this.master_username}:TOKEN@${aws_rds_cluster.this.endpoint}:${aws_rds_cluster.this.port}/${aws_rds_cluster.this.database_name}?sslmode=require"
}
