# ===========================================
# Production Environment — Outputs
# ===========================================

# ---------------------------------------------
# Networking
# ---------------------------------------------

output "vpc_id" {
  description = "VPC ID"
  value       = module.networking.vpc_id
}

# ---------------------------------------------
# EKS
# ---------------------------------------------

output "eks_cluster_name" {
  description = "EKS cluster name"
  value       = module.compute.eks_cluster_name
}

output "eks_cluster_endpoint" {
  description = "EKS cluster API endpoint"
  value       = module.compute.eks_cluster_endpoint
}

output "eks_cluster_ca_certificate" {
  description = "EKS cluster CA certificate (base64)"
  value       = module.compute.eks_cluster_ca_certificate
  sensitive   = true
}

# ---------------------------------------------
# Database
# ---------------------------------------------

output "rds_endpoint" {
  description = "RDS PostgreSQL endpoint"
  value       = module.database.rds_endpoint
}

output "documentdb_endpoint" {
  description = "DocumentDB cluster endpoint"
  value       = module.database.documentdb_endpoint
}

# ---------------------------------------------
# Cache
# ---------------------------------------------

output "redis_endpoint" {
  description = "ElastiCache Redis endpoint"
  value       = module.cache.elasticache_endpoint
}

# ---------------------------------------------
# MSK (Kafka)
# ---------------------------------------------

output "msk_bootstrap_brokers" {
  description = "MSK bootstrap brokers (TLS)"
  value       = module.msk.bootstrap_brokers_tls
}

output "msk_bootstrap_brokers_sasl" {
  description = "MSK bootstrap brokers (SASL/SCRAM)"
  value       = module.msk.bootstrap_brokers_sasl_scram
}

# ---------------------------------------------
# OpenSearch
# ---------------------------------------------

output "opensearch_endpoint" {
  description = "OpenSearch domain endpoint"
  value       = module.opensearch.domain_endpoint
}

# ---------------------------------------------
# Load Balancer
# ---------------------------------------------

output "alb_dns_name" {
  description = "ALB DNS name"
  value       = module.loadbalancer.alb_dns_name
}

# ---------------------------------------------
# CDN (CloudFront)
# ---------------------------------------------

output "cloudfront_domain_name" {
  description = "CloudFront distribution domain name"
  value       = var.enable_cdn ? module.cdn[0].cloudfront_domain_name : null
}

# ---------------------------------------------
# ECR
# ---------------------------------------------

output "ecr_repository_url" {
  description = "ECR repository URL"
  value       = module.registry.ecr_repository_url
}

# ---------------------------------------------
# Monitoring
# ---------------------------------------------

output "sns_alerts_topic_arn" {
  description = "SNS topic ARN for alerts"
  value       = module.monitoring.sns_topic_alerts_arn
}

# ---------------------------------------------
# Security
# ---------------------------------------------

output "kms_key_arn" {
  description = "KMS key ARN"
  value       = module.security.kms_key_arn
}

output "waf_web_acl_arn" {
  description = "WAF Web ACL ARN"
  value       = module.security.waf_web_acl_arn
}

# ---------------------------------------------
# CloudTrail
# ---------------------------------------------

output "cloudtrail_arn" {
  description = "CloudTrail trail ARN"
  value       = var.enable_cloudtrail ? module.cloudtrail[0].trail_arn : null
}
