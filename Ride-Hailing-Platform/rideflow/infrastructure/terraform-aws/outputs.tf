# ===========================================
# RideFlow AWS Infrastructure Outputs
# ===========================================

# ===========================================
# NETWORKING
# ===========================================

output "vpc_id" {
  description = "VPC ID"
  value       = module.networking.vpc_id
}

output "vpc_cidr" {
  description = "VPC CIDR block"
  value       = module.networking.vpc_cidr
}

output "public_subnet_ids" {
  description = "Public subnet IDs"
  value       = module.networking.public_subnet_ids
}

output "private_subnet_ids" {
  description = "Private subnet IDs"
  value       = module.networking.private_subnet_ids
}

output "nat_gateway_ips" {
  description = "NAT Gateway public IPs"
  value       = module.networking.nat_gateway_ips
}

# ===========================================
# EKS
# ===========================================

output "eks_cluster_name" {
  description = "EKS cluster name"
  value       = module.eks.cluster_name
}

output "eks_cluster_endpoint" {
  description = "EKS cluster endpoint"
  value       = module.eks.cluster_endpoint
}

output "eks_cluster_ca_certificate" {
  description = "EKS cluster CA certificate"
  value       = module.eks.cluster_ca_certificate
  sensitive   = true
}

output "eks_cluster_oidc_issuer_url" {
  description = "EKS cluster OIDC issuer URL"
  value       = module.eks.cluster_oidc_issuer_url
}

output "eks_node_groups" {
  description = "EKS node groups"
  value       = module.eks.node_groups
}

output "eks_kubectl_config" {
  description = "kubectl config command"
  value       = "aws eks update-kubeconfig --region ${var.aws_region} --name ${module.eks.cluster_name}"
}

# ===========================================
# RDS
# ===========================================

output "rds_endpoint" {
  description = "RDS endpoint"
  value       = module.rds.endpoint
}

output "rds_port" {
  description = "RDS port"
  value       = module.rds.port
}

output "rds_database_name" {
  description = "RDS database name"
  value       = module.rds.database_name
}

output "rds_connection_string" {
  description = "RDS connection string (without password)"
  value       = "postgresql://${var.db_username}@${module.rds.endpoint}:${module.rds.port}/${module.rds.database_name}"
  sensitive   = true
}

# ===========================================
# ELASTICACHE
# ===========================================

output "elasticache_endpoint" {
  description = "ElastiCache primary endpoint"
  value       = module.elasticache.primary_endpoint
}

output "elasticache_reader_endpoint" {
  description = "ElastiCache reader endpoint"
  value       = module.elasticache.reader_endpoint
}

output "elasticache_port" {
  description = "ElastiCache port"
  value       = module.elasticache.port
}

# ===========================================
# ECR
# ===========================================

output "ecr_repository_urls" {
  description = "ECR repository URLs"
  value       = module.ecr.repository_urls
}

output "ecr_registry_id" {
  description = "ECR registry ID"
  value       = module.ecr.registry_id
}

# ===========================================
# MESSAGING
# ===========================================

output "sqs_queue_urls" {
  description = "SQS queue URLs"
  value       = module.messaging.queue_urls
}

output "sqs_queue_arns" {
  description = "SQS queue ARNs"
  value       = module.messaging.queue_arns
}

output "sns_topic_arns" {
  description = "SNS topic ARNs"
  value       = module.messaging.topic_arns
}

# ===========================================
# COGNITO
# ===========================================

output "cognito_user_pool_id" {
  description = "Cognito User Pool ID"
  value       = module.cognito.user_pool_id
}

output "cognito_user_pool_arn" {
  description = "Cognito User Pool ARN"
  value       = module.cognito.user_pool_arn
}

output "cognito_user_pool_endpoint" {
  description = "Cognito User Pool endpoint"
  value       = module.cognito.user_pool_endpoint
}

output "cognito_app_client_ids" {
  description = "Cognito App Client IDs"
  value       = module.cognito.app_client_ids
  sensitive   = true
}

output "cognito_domain" {
  description = "Cognito domain"
  value       = module.cognito.domain
}

# ===========================================
# CDN
# ===========================================

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID"
  value       = module.cdn.distribution_id
}

output "cloudfront_domain_name" {
  description = "CloudFront domain name"
  value       = module.cdn.domain_name
}

# ===========================================
# MONITORING
# ===========================================

output "cloudwatch_log_group_names" {
  description = "CloudWatch Log Group names"
  value       = module.monitoring.log_group_names
}

output "cloudwatch_dashboard_url" {
  description = "CloudWatch dashboard URL"
  value       = "https://${var.aws_region}.console.aws.amazon.com/cloudwatch/home?region=${var.aws_region}#dashboards:name=${local.resource_prefix}"
}

# ===========================================
# COST MANAGEMENT
# ===========================================

output "budget_name" {
  description = "AWS Budget name"
  value       = module.cost_management.budget_name
}

output "cost_anomaly_monitor_arn" {
  description = "Cost anomaly monitor ARN"
  value       = module.cost_management.anomaly_monitor_arn
}

# ===========================================
# SUMMARY
# ===========================================

output "environment_summary" {
  description = "Environment summary"
  value = {
    environment         = var.environment
    region             = var.aws_region
    vpc_id             = module.networking.vpc_id
    eks_cluster        = module.eks.cluster_name
    rds_endpoint       = module.rds.endpoint
    redis_endpoint     = module.elasticache.primary_endpoint
    ecr_registry       = module.ecr.registry_id
    cognito_user_pool  = module.cognito.user_pool_id
    cloudfront_domain  = module.cdn.domain_name
    monthly_budget     = var.monthly_budget_amount
  }
}
