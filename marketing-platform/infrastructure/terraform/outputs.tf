# ═══════════════════════════════════════════════════════════════════════════════════════════════
# GLOBAL SAAS MARKETING PLATFORM - TERRAFORM OUTPUTS
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# ─────────────────────────────────────────────────────────────────────────────────────────────
# NETWORKING OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "vpc_id" {
  description = "VPC ID"
  value       = module.networking.vpc_id
}

output "private_subnet_ids" {
  description = "Private subnet IDs"
  value       = module.networking.private_subnet_ids
}

output "public_subnet_ids" {
  description = "Public subnet IDs"
  value       = module.networking.public_subnet_ids
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# EKS OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "eks_cluster_name" {
  description = "EKS cluster name"
  value       = module.eks_cluster.cluster_name
}

output "eks_cluster_endpoint" {
  description = "EKS cluster endpoint"
  value       = module.eks_cluster.cluster_endpoint
  sensitive   = true
}

output "eks_cluster_oidc_issuer" {
  description = "EKS cluster OIDC issuer URL"
  value       = module.eks_cluster.oidc_issuer
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# DATABASE OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "rds_cluster_endpoint" {
  description = "RDS Aurora cluster endpoint"
  value       = module.rds_aurora.cluster_endpoint
  sensitive   = true
}

output "rds_cluster_reader_endpoint" {
  description = "RDS Aurora cluster reader endpoint"
  value       = module.rds_aurora.cluster_reader_endpoint
  sensitive   = true
}

output "elasticache_endpoint" {
  description = "ElastiCache Redis endpoint"
  value       = module.elasticache.primary_endpoint
  sensitive   = true
}

output "opensearch_endpoint" {
  description = "OpenSearch domain endpoint"
  value       = module.opensearch.domain_endpoint
  sensitive   = true
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# STORAGE OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "s3_bucket_arns" {
  description = "S3 bucket ARNs"
  value       = module.s3_storage.bucket_arns
}

output "cloudfront_distribution_domain" {
  description = "CloudFront distribution domain name"
  value       = module.cloudfront_cdn.distribution_domain
}

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID"
  value       = module.cloudfront_cdn.distribution_id
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# API GATEWAY OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "api_gateway_url" {
  description = "API Gateway invoke URL"
  value       = module.api_gateway.invoke_url
}

output "api_gateway_domain" {
  description = "API Gateway custom domain"
  value       = module.api_gateway.api_domain
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# AUTH OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "cognito_user_pool_id" {
  description = "Cognito User Pool ID"
  value       = module.cognito_auth.user_pool_id
}

output "cognito_app_client_ids" {
  description = "Cognito App Client IDs"
  value       = module.cognito_auth.app_client_ids
  sensitive   = true
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# MESSAGING OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "sqs_queue_urls" {
  description = "SQS queue URLs"
  value       = module.sqs_queues.queue_urls
}

output "sns_topic_arns" {
  description = "SNS topic ARNs"
  value       = module.sns_topics.topic_arns
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# DNS OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "route53_zone_id" {
  description = "Route53 hosted zone ID"
  value       = module.route53_dns.zone_id
}

output "nameservers" {
  description = "Route53 nameservers"
  value       = module.route53_dns.nameservers
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# SECURITY OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────────────────────

output "kms_key_arn" {
  description = "KMS key ARN for encryption"
  value       = module.security_baseline.kms_key_arn
}

output "waf_web_acl_arn" {
  description = "WAF Web ACL ARN"
  value       = module.waf_shield.regional_web_acl_arn
}
