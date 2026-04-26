# ===========================================
# RideFlow Terraform Outputs
# AWS Configuration
# ===========================================

# ===========================================
# NETWORKING
# ===========================================
output "vpc_id" {
  description = "ID of the VPC"
  value       = module.networking.vpc_id
}

output "vpc_cidr" {
  description = "CIDR block of the VPC"
  value       = module.networking.vpc_cidr
}

output "private_subnet_ids" {
  description = "IDs of the private subnets"
  value       = module.networking.private_subnet_ids
}

# ===========================================
# KUBERNETES (EKS)
# ===========================================
output "eks_cluster_name" {
  description = "Name of the EKS cluster"
  value       = module.compute.eks_cluster_name
}

output "eks_cluster_arn" {
  description = "ARN of the EKS cluster"
  value       = module.compute.eks_cluster_arn
}

output "eks_cluster_endpoint" {
  description = "EKS cluster API server endpoint"
  value       = module.compute.eks_cluster_endpoint
  sensitive   = true
}

output "eks_kubeconfig" {
  description = "kubectl configuration for EKS cluster"
  value       = module.compute.eks_kubeconfig
  sensitive   = true
}

# ===========================================
# CONTAINER REGISTRY (ECR)
# ===========================================
output "ecr_repository_url" {
  description = "ECR repository URL"
  value       = module.registry.ecr_repository_url
}

output "ecr_repository_arn" {
  description = "ECR repository ARN"
  value       = module.registry.ecr_repository_arn
}

# ===========================================
# DATABASE (RDS)
# ===========================================
output "rds_endpoint" {
  description = "RDS PostgreSQL endpoint"
  value       = module.database.rds_endpoint
}

output "rds_connection_string" {
  description = "RDS PostgreSQL connection string"
  value       = module.database.rds_connection_string
  sensitive   = true
}

output "documentdb_endpoint" {
  description = "DocumentDB (MongoDB) endpoint"
  value       = module.database.documentdb_endpoint
}

output "documentdb_connection_string" {
  description = "DocumentDB connection string"
  value       = module.database.documentdb_connection_string
  sensitive   = true
}

# ===========================================
# CACHE (ElastiCache)
# ===========================================
output "elasticache_endpoint" {
  description = "ElastiCache Redis endpoint"
  value       = module.cache.elasticache_endpoint
}

output "elasticache_connection_string" {
  description = "ElastiCache Redis connection string"
  value       = module.cache.elasticache_connection_string
  sensitive   = true
}

# ===========================================
# MESSAGING (SQS/SNS/Kinesis)
# ===========================================
output "sqs_queue_urls" {
  description = "SQS queue URLs"
  value       = module.messaging.sqs_queue_urls
}

output "sns_topic_arns" {
  description = "SNS topic ARNs"
  value       = module.messaging.sns_topic_arns
}

output "kinesis_stream_arns" {
  description = "Kinesis stream ARNs"
  value       = module.messaging.kinesis_stream_arns
}

# ===========================================
# SECURITY (Secrets Manager)
# ===========================================
output "secrets_manager_arn" {
  description = "Secrets Manager ARN"
  value       = module.security.secrets_manager_arn
}

output "kms_key_arn" {
  description = "KMS key ARN for encryption"
  value       = module.security.kms_key_arn
}

# ===========================================
# MONITORING (CloudWatch)
# ===========================================
output "cloudwatch_log_group_name" {
  description = "CloudWatch log group name"
  value       = module.monitoring.cloudwatch_log_group_name
}

output "cloudwatch_log_group_arn" {
  description = "CloudWatch log group ARN"
  value       = module.monitoring.cloudwatch_log_group_arn
}

# ===========================================
# CDN (CloudFront)
# ===========================================
output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID"
  value       = module.cdn.cloudfront_distribution_id
}

output "cloudfront_domain_name" {
  description = "CloudFront distribution domain name"
  value       = module.cdn.cloudfront_domain_name
}
