# ===========================================
# RideFlow Terraform Outputs (AWS)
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

output "public_subnet_ids" {
  description = "IDs of public subnets"
  value       = module.networking.public_subnet_ids
}

output "private_subnet_ids" {
  description = "IDs of private subnets"
  value       = module.networking.private_subnet_ids
}

# ===========================================
# KUBERNETES (EKS)
# ===========================================
output "eks_cluster_name" {
  description = "Name of the EKS cluster"
  value       = module.compute.eks_cluster_name
}

output "eks_cluster_endpoint" {
  description = "EKS cluster API endpoint"
  value       = module.compute.eks_cluster_endpoint
  sensitive   = true
}

output "eks_cluster_arn" {
  description = "ARN of the EKS cluster"
  value       = module.compute.eks_cluster_arn
}

output "eks_kubeconfig_command" {
  description = "Command to configure kubectl"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.compute.eks_cluster_name}"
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
# DATABASE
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
  description = "DocumentDB cluster endpoint"
  value       = module.database.documentdb_endpoint
}

output "documentdb_connection_string" {
  description = "DocumentDB connection string"
  value       = module.database.documentdb_connection_string
  sensitive   = true
}

# ===========================================
# CACHE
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
# MESSAGING
# ===========================================
output "sqs_ride_requests_url" {
  description = "SQS ride requests queue URL"
  value       = module.messaging.sqs_ride_requests_url
}

output "sns_ride_events_arn" {
  description = "SNS ride events topic ARN"
  value       = module.messaging.sns_ride_events_arn
}

output "kinesis_location_tracking_arn" {
  description = "Kinesis location tracking stream ARN"
  value       = module.messaging.kinesis_location_tracking_arn
}

# ===========================================
# SECURITY
# ===========================================
output "secrets_manager_arn" {
  description = "Secrets Manager ARN"
  value       = module.security.secrets_manager_arn
}

output "kms_key_arn" {
  description = "KMS key ARN"
  value       = module.security.kms_key_arn
}

output "waf_web_acl_arn" {
  description = "WAF Web ACL ARN"
  value       = module.security.waf_web_acl_arn
}

# ===========================================
# MONITORING
# ===========================================
output "cloudwatch_log_group_app" {
  description = "CloudWatch log group for application"
  value       = module.monitoring.cloudwatch_log_group_app_name
}

output "sns_alerts_topic_arn" {
  description = "SNS topic ARN for alerts"
  value       = module.monitoring.sns_topic_alerts_arn
}

# ===========================================
# CDN
# ===========================================
output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID"
  value       = module.cdn.cloudfront_distribution_id
}

output "cloudfront_domain_name" {
  description = "CloudFront distribution domain name"
  value       = module.cdn.cloudfront_domain_name
}

# ===========================================
# WEBSOCKET (API Gateway)
# ===========================================
output "websocket_api_endpoint" {
  description = "WebSocket API endpoint"
  value       = module.websocket.websocket_api_endpoint
}

# ===========================================
# LOAD BALANCER
# ===========================================
output "alb_dns_name" {
  description = "ALB DNS name"
  value       = module.loadbalancer.alb_dns_name
}

output "alb_arn" {
  description = "ALB ARN"
  value       = module.loadbalancer.alb_arn
}

# ===========================================
# SUMMARY
# ===========================================
output "deployment_info" {
  description = "Deployment information summary"
  value = {
    region           = var.aws_region
    eks_cluster      = module.compute.eks_cluster_name
    ecr_repository   = module.registry.ecr_repository_url
    secrets_manager  = module.security.secrets_manager_arn
    websocket_api    = module.websocket.websocket_api_endpoint
    cloudfront_url   = "https://${module.cdn.cloudfront_domain_name}"
    alb_url          = "https://${module.loadbalancer.alb_dns_name}"
  }
}
