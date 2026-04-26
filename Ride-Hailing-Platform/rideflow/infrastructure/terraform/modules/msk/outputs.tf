# ===========================================
# MSK Module Outputs (Amazon Managed Streaming for Apache Kafka)
# ===========================================

output "bootstrap_brokers_tls" {
  description = "TLS connection string for Kafka clients"
  value       = aws_msk_cluster.this.bootstrap_brokers_tls
}

output "bootstrap_brokers_sasl_scram" {
  description = "SASL/SCRAM connection string for Kafka clients"
  value       = aws_msk_cluster.this.bootstrap_brokers_sasl_scram
}

output "zookeeper_connect" {
  description = "ZooKeeper connection string"
  value       = aws_msk_cluster.this.zookeeper_connect_string
}

output "cluster_arn" {
  description = "ARN of the MSK cluster"
  value       = aws_msk_cluster.this.arn
}

output "cluster_name" {
  description = "Name of the MSK cluster"
  value       = aws_msk_cluster.this.cluster_name
}

output "security_group_id" {
  description = "Security group ID attached to the MSK cluster"
  value       = aws_security_group.msk.id
}

output "configuration_arn" {
  description = "ARN of the MSK cluster configuration"
  value       = aws_msk_configuration.this.arn
}

output "configuration_revision" {
  description = "Latest revision of the MSK cluster configuration"
  value       = aws_msk_configuration.this.latest_revision
}

output "kms_key_arn" {
  description = "KMS key ARN used for MSK encryption"
  value       = local.kms_key_arn
}

output "cloudwatch_log_group_name" {
  description = "CloudWatch log group name for MSK broker logs"
  value       = aws_cloudwatch_log_group.msk_broker.name
}

output "sasl_secret_arn" {
  description = "ARN of the Secrets Manager secret for SASL/SCRAM credentials"
  value       = aws_secretsmanager_secret.msk_sasl.arn
}
