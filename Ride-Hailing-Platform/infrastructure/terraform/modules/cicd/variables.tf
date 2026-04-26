# ===========================================
# RideFlow CI/CD Module Variables
# ===========================================

# ===========================================
# GENERAL
# ===========================================
variable "resource_prefix" {
  description = "Prefix for resource names"
  type        = string
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "tags" {
  description = "Common tags for all resources"
  type        = map(string)
  default     = {}
}

# ===========================================
# GITHUB CONFIGURATION
# ===========================================
variable "github_repo" {
  description = "GitHub repository in format 'owner/repo'"
  type        = string
}

variable "github_branch" {
  description = "GitHub branch to trigger pipeline"
  type        = string
  default     = "main"
}

# ===========================================
# ECR CONFIGURATION
# ===========================================
variable "ecr_repository_urls" {
  description = "Map of service names to ECR repository URLs"
  type        = map(string)
  default     = {}
}

# ===========================================
# EKS CONFIGURATION
# ===========================================
variable "eks_cluster_name" {
  description = "Name of the EKS cluster for deployments"
  type        = string
}

variable "staging_namespace" {
  description = "Kubernetes namespace for staging deployments"
  type        = string
  default     = "staging"
}

variable "prod_namespace" {
  description = "Kubernetes namespace for production deployments"
  type        = string
  default     = "production"
}

# ===========================================
# NETWORKING
# ===========================================
variable "vpc_id" {
  description = "VPC ID for CodeBuild projects"
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnet IDs for CodeBuild projects"
  type        = list(string)
}

# ===========================================
# BUILD CONFIGURATION
# ===========================================
variable "build_compute_type" {
  description = "CodeBuild compute type"
  type        = string
  default     = "BUILD_GENERAL1_MEDIUM"
  validation {
    condition = contains([
      "BUILD_GENERAL1_SMALL",
      "BUILD_GENERAL1_MEDIUM",
      "BUILD_GENERAL1_LARGE",
      "BUILD_GENERAL1_2XLARGE"
    ], var.build_compute_type)
    error_message = "Invalid compute type. Must be BUILD_GENERAL1_SMALL, BUILD_GENERAL1_MEDIUM, BUILD_GENERAL1_LARGE, or BUILD_GENERAL1_2XLARGE."
  }
}

variable "build_image" {
  description = "Docker image for CodeBuild"
  type        = string
  default     = "aws/codebuild/amazonlinux2-x86_64-standard:5.0"
}

variable "build_timeout" {
  description = "Build timeout in minutes"
  type        = number
  default     = 30
}

variable "test_timeout" {
  description = "Test timeout in minutes"
  type        = number
  default     = 30
}

variable "deploy_timeout" {
  description = "Deploy timeout in minutes"
  type        = number
  default     = 20
}

# ===========================================
# BUILDSPEC FILES
# ===========================================
variable "buildspec_build" {
  description = "Path to buildspec file for build stage"
  type        = string
  default     = "buildspec-build.yml"
}

variable "buildspec_test" {
  description = "Path to buildspec file for test stage"
  type        = string
  default     = "buildspec-test.yml"
}

variable "buildspec_deploy" {
  description = "Path to buildspec file for deploy stage"
  type        = string
  default     = "buildspec-deploy.yml"
}

# ===========================================
# NOTIFICATIONS
# ===========================================
variable "notification_emails" {
  description = "Email addresses for pipeline notifications"
  type        = list(string)
  default     = []
}

variable "approval_emails" {
  description = "Email addresses for manual approval notifications"
  type        = list(string)
  default     = []
}

# ===========================================
# LOGGING & RETENTION
# ===========================================
variable "log_retention_days" {
  description = "CloudWatch log retention in days"
  type        = number
  default     = 30
}

variable "artifact_retention_days" {
  description = "S3 artifact retention in days"
  type        = number
  default     = 90
}

# ===========================================
# ENVIRONMENT NAMES
# ===========================================
variable "environments" {
  description = "List of environment names for multi-environment pipelines"
  type        = list(string)
  default     = ["dev", "staging", "prod"]
}
