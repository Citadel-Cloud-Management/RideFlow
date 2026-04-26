# ===========================================
# OpenSearch Module Outputs (Amazon OpenSearch Service)
# ===========================================

output "domain_endpoint" {
  description = "Domain-specific endpoint for the OpenSearch domain (HTTPS)"
  value       = aws_opensearch_domain.this.endpoint
}

output "dashboard_endpoint" {
  description = "Domain-specific endpoint for OpenSearch Dashboards"
  value       = "${aws_opensearch_domain.this.endpoint}/_dashboards"
}

output "domain_arn" {
  description = "ARN of the OpenSearch domain"
  value       = aws_opensearch_domain.this.arn
}

output "domain_id" {
  description = "Unique identifier for the OpenSearch domain"
  value       = aws_opensearch_domain.this.domain_id
}

output "domain_name" {
  description = "Name of the OpenSearch domain"
  value       = aws_opensearch_domain.this.domain_name
}

output "security_group_id" {
  description = "Security group ID attached to the OpenSearch domain"
  value       = aws_security_group.opensearch.id
}

output "kms_key_arn" {
  description = "KMS key ARN used for OpenSearch encryption"
  value       = local.kms_key_arn
}

output "snapshot_bucket_arn" {
  description = "S3 bucket ARN for OpenSearch snapshots (empty if disabled)"
  value       = var.enable_snapshot_to_s3 ? aws_s3_bucket.opensearch_snapshots[0].arn : ""
}

output "snapshot_role_arn" {
  description = "IAM role ARN for OpenSearch snapshot repository (empty if disabled)"
  value       = var.enable_snapshot_to_s3 ? aws_iam_role.opensearch_snapshot[0].arn : ""
}

output "cloudwatch_log_group_index_slow" {
  description = "CloudWatch log group name for index slow logs"
  value       = aws_cloudwatch_log_group.opensearch_index_slow.name
}

output "cloudwatch_log_group_search_slow" {
  description = "CloudWatch log group name for search slow logs"
  value       = aws_cloudwatch_log_group.opensearch_search_slow.name
}

output "cloudwatch_log_group_application" {
  description = "CloudWatch log group name for application logs"
  value       = aws_cloudwatch_log_group.opensearch_es_application.name
}
