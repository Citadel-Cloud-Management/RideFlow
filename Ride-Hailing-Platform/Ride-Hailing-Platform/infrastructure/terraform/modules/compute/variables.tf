# ===========================================
# Compute Module Variables (AWS EKS)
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

variable "vpc_id" {
  description = "ID of the VPC"
  type        = string
}

variable "private_subnet_ids" {
  description = "IDs of private subnets for EKS nodes"
  type        = list(string)
}

variable "eks_security_group_id" {
  description = "ID of the EKS security group"
  type        = string
}

variable "ecr_repository_url" {
  description = "URL of the ECR repository"
  type        = string
}

variable "secrets_manager_arn" {
  description = "ARN of Secrets Manager"
  type        = string
}

variable "kubernetes_version" {
  description = "Kubernetes version"
  type        = string
}

variable "eks_node_instance_types" {
  description = "Instance types for EKS nodes"
  type        = list(string)
}

variable "eks_desired_capacity" {
  description = "Desired number of nodes"
  type        = number
}

variable "eks_min_size" {
  description = "Minimum number of nodes"
  type        = number
}

variable "eks_max_size" {
  description = "Maximum number of nodes"
  type        = number
}
