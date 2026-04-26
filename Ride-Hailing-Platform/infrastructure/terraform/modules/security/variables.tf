# ===========================================
# Security Module Variables (AWS Secrets Manager, KMS, WAF)
# ===========================================

variable "resource_prefix" {
  description = "Prefix for resource naming"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
}

variable "eks_oidc_provider_arn" {
  description = "ARN of EKS OIDC provider for IAM roles"
  type        = string
}

variable "eks_oidc_provider" {
  description = "EKS OIDC provider URL (without https://)"
  type        = string
}
