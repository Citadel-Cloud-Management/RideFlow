# ===========================================
# Container Registry Module Outputs (AWS ECR)
# Per-service ECR repository outputs
# ===========================================

# Map of service name to repository URL
output "ecr_repository_urls" {
  description = "Map of service names to ECR repository URLs"
  value = {
    for name, repo in aws_ecr_repository.services : name => repo.repository_url
  }
}

# Map of service name to repository ARN
output "ecr_repository_arns" {
  description = "Map of service names to ECR repository ARNs"
  value = {
    for name, repo in aws_ecr_repository.services : name => repo.arn
  }
}

# Map of service name to repository name
output "ecr_repository_names" {
  description = "Map of service names to ECR repository names"
  value = {
    for name, repo in aws_ecr_repository.services : name => repo.name
  }
}

# ECR registry ID (same for all repos in account)
output "ecr_registry_id" {
  description = "ECR registry ID"
  value       = length(aws_ecr_repository.services) > 0 ? values(aws_ecr_repository.services)[0].registry_id : ""
}

# ECR registry URL base
output "ecr_registry_url" {
  description = "ECR registry base URL"
  value       = length(aws_ecr_repository.services) > 0 ? split("/", values(aws_ecr_repository.services)[0].repository_url)[0] : ""
}

# List of all repository URLs (for CI/CD pipeline)
output "ecr_repository_url_list" {
  description = "List of all ECR repository URLs"
  value       = [for repo in aws_ecr_repository.services : repo.repository_url]
}

# Legacy single repository URL (if created, for backward compatibility)
output "ecr_repository_url" {
  description = "Legacy single ECR repository URL (deprecated)"
  value       = var.create_legacy_repo && length(aws_ecr_repository.main) > 0 ? aws_ecr_repository.main[0].repository_url : ""
}

# Individual service repository URLs for easy reference
output "api_gateway_repository_url" {
  description = "API Gateway ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "api-gateway", null) != null ? aws_ecr_repository.services["api-gateway"].repository_url : ""
}

output "user_service_repository_url" {
  description = "User Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "user-service", null) != null ? aws_ecr_repository.services["user-service"].repository_url : ""
}

output "ride_service_repository_url" {
  description = "Ride Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "ride-service", null) != null ? aws_ecr_repository.services["ride-service"].repository_url : ""
}

output "driver_service_repository_url" {
  description = "Driver Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "driver-service", null) != null ? aws_ecr_repository.services["driver-service"].repository_url : ""
}

output "payment_service_repository_url" {
  description = "Payment Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "payment-service", null) != null ? aws_ecr_repository.services["payment-service"].repository_url : ""
}

output "notification_service_repository_url" {
  description = "Notification Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "notification-service", null) != null ? aws_ecr_repository.services["notification-service"].repository_url : ""
}

output "matching_service_repository_url" {
  description = "Matching Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "matching-service", null) != null ? aws_ecr_repository.services["matching-service"].repository_url : ""
}

output "pricing_service_repository_url" {
  description = "Pricing Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "pricing-service", null) != null ? aws_ecr_repository.services["pricing-service"].repository_url : ""
}

output "location_service_repository_url" {
  description = "Location Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "location-service", null) != null ? aws_ecr_repository.services["location-service"].repository_url : ""
}

output "analytics_service_repository_url" {
  description = "Analytics Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "analytics-service", null) != null ? aws_ecr_repository.services["analytics-service"].repository_url : ""
}

output "admin_service_repository_url" {
  description = "Admin Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "admin-service", null) != null ? aws_ecr_repository.services["admin-service"].repository_url : ""
}

output "ai_service_repository_url" {
  description = "AI Service ECR repository URL"
  value       = lookup(aws_ecr_repository.services, "ai-service", null) != null ? aws_ecr_repository.services["ai-service"].repository_url : ""
}
