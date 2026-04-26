# ===========================================
# Container Registry Module Outputs (AWS ECR)
# ===========================================

output "ecr_repository_url" {
  description = "ECR repository URL"
  value       = aws_ecr_repository.main.repository_url
}

output "ecr_repository_arn" {
  description = "ECR repository ARN"
  value       = aws_ecr_repository.main.arn
}

output "ecr_repository_name" {
  description = "ECR repository name"
  value       = aws_ecr_repository.main.name
}

output "ecr_registry_id" {
  description = "ECR registry ID"
  value       = aws_ecr_repository.main.registry_id
}
