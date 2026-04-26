# ===========================================
# Karpenter Module Variables
# ===========================================

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "resource_prefix" {
  description = "Prefix for all resource names"
  type        = string
  default     = "rideflow"
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# ---------------------------------------------
# EKS Cluster
# ---------------------------------------------

variable "eks_cluster_name" {
  description = "Name of the EKS cluster"
  type        = string
}

variable "eks_cluster_endpoint" {
  description = "EKS cluster API endpoint"
  type        = string
}

variable "eks_oidc_provider_arn" {
  description = "ARN of the EKS OIDC identity provider"
  type        = string
}

variable "eks_oidc_provider" {
  description = "EKS OIDC provider URL without https:// prefix"
  type        = string
}

variable "eks_node_role_arn" {
  description = "ARN of the EKS node IAM role (for Karpenter-launched nodes)"
  type        = string
}

# ---------------------------------------------
# Networking
# ---------------------------------------------

variable "vpc_id" {
  description = "VPC ID for subnet and security group discovery"
  type        = string
}

variable "private_subnet_ids" {
  description = "List of private subnet IDs for Karpenter nodes"
  type        = list(string)
}

variable "node_security_group_id" {
  description = "Security group ID for EKS worker nodes"
  type        = string
}

# ---------------------------------------------
# Karpenter Configuration
# ---------------------------------------------

variable "karpenter_chart_version" {
  description = "Helm chart version for Karpenter"
  type        = string
  default     = "1.1.1"
}

variable "karpenter_namespace" {
  description = "Kubernetes namespace for Karpenter"
  type        = string
  default     = "kube-system"
}

# ---------------------------------------------
# Default NodePool Configuration
# ---------------------------------------------

variable "default_instance_types" {
  description = "Allowed instance types for the default NodePool"
  type        = list(string)
  default     = ["m5.large", "m5.xlarge", "c5.large", "c5.xlarge", "m6i.large", "m6i.xlarge"]
}

variable "default_capacity_types" {
  description = "Capacity types for the default NodePool (on-demand, spot)"
  type        = list(string)
  default     = ["on-demand", "spot"]
}

variable "default_architectures" {
  description = "CPU architectures for the default NodePool"
  type        = list(string)
  default     = ["amd64"]
}

variable "cpu_limit" {
  description = "Maximum total CPU cores across all Karpenter-managed nodes"
  type        = number
  default     = 100
}

variable "memory_limit_gi" {
  description = "Maximum total memory in GiB across all Karpenter-managed nodes"
  type        = number
  default     = 400
}

variable "consolidate_after" {
  description = "Duration after which underutilized nodes are consolidated"
  type        = string
  default     = "30s"
}

variable "expire_after" {
  description = "Maximum lifetime of a node before forced replacement"
  type        = string
  default     = "720h"
}

# ---------------------------------------------
# AMI Configuration
# ---------------------------------------------

variable "ami_family" {
  description = "AMI family for Karpenter nodes"
  type        = string
  default     = "AL2023"
}

variable "volume_size_gi" {
  description = "Root volume size in GiB for Karpenter nodes"
  type        = number
  default     = 50
}

variable "volume_type" {
  description = "Root volume type for Karpenter nodes"
  type        = string
  default     = "gp3"
}

variable "volume_iops" {
  description = "IOPS for the root volume (gp3)"
  type        = number
  default     = 3000
}

variable "volume_throughput" {
  description = "Throughput in MiB/s for the root volume (gp3)"
  type        = number
  default     = 125
}

# ---------------------------------------------
# Interruption Handling
# ---------------------------------------------

variable "enable_interruption_handling" {
  description = "Enable SQS-based spot interruption handling"
  type        = bool
  default     = true
}
