# ===========================================
# AI Lambda Module Variables
# ===========================================

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
  default     = {}
}

variable "aws_account_id" {
  description = "AWS Account ID"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID for Lambda functions"
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnet IDs for Lambda VPC configuration"
  type        = list(string)
}

variable "ai_container_image_uri" {
  description = "ECR image URI for AI prediction Lambda"
  type        = string
}

variable "demand_model_image_uri" {
  description = "ECR image URI for demand prediction Lambda"
  type        = string
}

variable "fraud_model_image_uri" {
  description = "ECR image URI for fraud detection Lambda"
  type        = string
}

variable "lambda_memory_size" {
  description = "Memory size for Lambda functions (MB)"
  type        = number
  default     = 2048
}

variable "redis_endpoint" {
  description = "Redis endpoint for model caching"
  type        = string
  default     = ""
}

variable "database_secret_arn" {
  description = "ARN of database credentials secret"
  type        = string
}

variable "allowed_origins" {
  description = "Allowed CORS origins"
  type        = list(string)
  default     = ["*"]
}

variable "enable_provisioned_concurrency" {
  description = "Enable provisioned concurrency for production"
  type        = bool
  default     = false
}

variable "provisioned_concurrency" {
  description = "Number of provisioned concurrent executions"
  type        = number
  default     = 2
}
