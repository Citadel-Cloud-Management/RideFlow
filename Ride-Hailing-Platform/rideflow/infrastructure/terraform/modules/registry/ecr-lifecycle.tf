# ===========================================
# RideFlow ECR Lifecycle Policies
# Cost-Optimized Image Retention (Keep Last 10)
# ===========================================

locals {
  cost_tags = merge(var.tags, {
    CostCenter    = "rideflow-registry"
    Environment   = var.environment
    ManagedBy     = "terraform"
    CostOptimized = "true"
  })

  # All RideFlow microservices
  service_repositories = [
    "api-gateway",
    "auth-service",
    "user-service",
    "driver-service",
    "ride-service",
    "payment-service",
    "notification-service",
    "matching-service",
    "pricing-service",
    "negotiation-service",
    "pooling-service",
    "subscription-service",
    "loyalty-service",
    "admin-service",
    "driver-finance-service",
    "ai-service",
    "analytics-service",
    "maps-service",
    "safety-service",
    "sustainability-service",
    "fraud-service"
  ]
}

# ===========================================
# ECR Repositories for Each Service
# ===========================================

resource "aws_ecr_repository" "services" {
  for_each = toset(local.service_repositories)

  name                 = "rideflow/${each.key}"
  image_tag_mutability = var.environment == "prod" ? "IMMUTABLE" : "MUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = var.kms_key_arn != "" ? "KMS" : "AES256"
    kms_key         = var.kms_key_arn != "" ? var.kms_key_arn : null
  }

  tags = merge(local.cost_tags, {
    Service = each.key
  })
}

# ===========================================
# Cost-Optimized Lifecycle Policies
# Keep only last 10 images per service
# ===========================================

resource "aws_ecr_lifecycle_policy" "services" {
  for_each   = aws_ecr_repository.services
  repository = each.value.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Keep last ${var.image_retention_count} production images"
        selection = {
          tagStatus     = "tagged"
          tagPrefixList = ["v", "prod-", "release-"]
          countType     = "imageCountMoreThan"
          countNumber   = var.image_retention_count
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 2
        description  = "Keep last 5 staging images"
        selection = {
          tagStatus     = "tagged"
          tagPrefixList = ["staging-", "stg-"]
          countType     = "imageCountMoreThan"
          countNumber   = 5
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 3
        description  = "Keep last 3 dev images"
        selection = {
          tagStatus     = "tagged"
          tagPrefixList = ["dev-", "develop-", "feature-"]
          countType     = "imageCountMoreThan"
          countNumber   = 3
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 4
        description  = "Delete untagged images older than 1 day"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 1
        }
        action = { type = "expire" }
      },
      {
        rulePriority = 5
        description  = "Delete any remaining images older than 30 days"
        selection = {
          tagStatus   = "any"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 30
        }
        action = { type = "expire" }
      }
    ]
  })
}

# ===========================================
# Variables for ECR Lifecycle
# ===========================================

variable "image_retention_count" {
  description = "Number of images to retain per repository"
  type        = number
  default     = 10
}

variable "kms_key_arn" {
  description = "KMS key ARN for ECR encryption (optional)"
  type        = string
  default     = ""
}

# ===========================================
# Outputs
# ===========================================

output "service_repository_urls" {
  description = "Map of service names to ECR repository URLs"
  value       = { for k, v in aws_ecr_repository.services : k => v.repository_url }
}

output "service_repository_arns" {
  description = "Map of service names to ECR repository ARNs"
  value       = { for k, v in aws_ecr_repository.services : k => v.arn }
}
