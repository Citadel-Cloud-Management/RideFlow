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
  description = "VPC ID"
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnet IDs for EKS"
  type        = list(string)
}

variable "eks_security_group_id" {
  description = "Security group ID for EKS"
  type        = string
}

variable "eks_cluster_version" {
  description = "Kubernetes version"
  type        = string
}

variable "eks_node_instance_types" {
  description = "Instance types for node groups"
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

variable "enable_spot_instances" {
  description = "Enable spot instances"
  type        = bool
  default     = true
}

variable "eks_endpoint_public_access" {
  description = "Enable public access to EKS API endpoint. Should be false for production environments."
  type        = bool
  default     = false
}

variable "eks_public_access_cidrs" {
  description = "List of CIDR blocks that can access the EKS public endpoint. Only used when eks_endpoint_public_access is true."
  type        = list(string)
  default     = []

  validation {
    condition     = var.eks_endpoint_public_access == false || length(var.eks_public_access_cidrs) > 0
    error_message = "When public access is enabled, you must specify at least one CIDR block in eks_public_access_cidrs."
  }
}
