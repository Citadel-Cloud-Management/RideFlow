# ===========================================
# Marketing Platform ECR Registry Outputs
# ===========================================

# Map of service name to repository URL
output "repository_urls" {
  description = "Map of service names to ECR repository URLs"
  value = {
    for name, repo in aws_ecr_repository.services : name => repo.repository_url
  }
}

# Map of service name to repository ARN
output "repository_arns" {
  description = "Map of service names to ECR repository ARNs"
  value = {
    for name, repo in aws_ecr_repository.services : name => repo.arn
  }
}

# ECR registry ID
output "registry_id" {
  description = "ECR registry ID"
  value       = length(aws_ecr_repository.services) > 0 ? values(aws_ecr_repository.services)[0].registry_id : ""
}

# ECR registry URL base
output "registry_url" {
  description = "ECR registry base URL"
  value       = length(aws_ecr_repository.services) > 0 ? split("/", values(aws_ecr_repository.services)[0].repository_url)[0] : ""
}

# Individual service outputs
output "seo_service_url" {
  description = "SEO Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "seo-service", null) != null ? aws_ecr_repository.services["seo-service"].repository_url : ""
}

output "content_service_url" {
  description = "Content Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "content-service", null) != null ? aws_ecr_repository.services["content-service"].repository_url : ""
}

output "growth_service_url" {
  description = "Growth Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "growth-service", null) != null ? aws_ecr_repository.services["growth-service"].repository_url : ""
}

output "email_service_url" {
  description = "Email Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "email-service", null) != null ? aws_ecr_repository.services["email-service"].repository_url : ""
}

output "social_service_url" {
  description = "Social Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "social-service", null) != null ? aws_ecr_repository.services["social-service"].repository_url : ""
}

output "analytics_service_url" {
  description = "Analytics Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "analytics-service", null) != null ? aws_ecr_repository.services["analytics-service"].repository_url : ""
}

output "personalization_service_url" {
  description = "Personalization Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "personalization-service", null) != null ? aws_ecr_repository.services["personalization-service"].repository_url : ""
}

output "reputation_service_url" {
  description = "Reputation Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "reputation-service", null) != null ? aws_ecr_repository.services["reputation-service"].repository_url : ""
}

output "localization_service_url" {
  description = "Localization Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "localization-service", null) != null ? aws_ecr_repository.services["localization-service"].repository_url : ""
}

output "commerce_service_url" {
  description = "Commerce Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "commerce-service", null) != null ? aws_ecr_repository.services["commerce-service"].repository_url : ""
}

output "ai_content_service_url" {
  description = "AI Content Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "ai-content-service", null) != null ? aws_ecr_repository.services["ai-content-service"].repository_url : ""
}
