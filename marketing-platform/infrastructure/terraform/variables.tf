# ═══════════════════════════════════════════════════════════════════════════════════════════════
# GLOBAL SAAS MARKETING PLATFORM - TERRAFORM VARIABLES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# ─────────────────────────────────────────────────────────────────────────────────────────────
# GENERAL CONFIGURATION
# ─────────────────────────────────────────────────────────────────────────────────────────────

variable "project_name" {
  description = "Name of the project"
  type        = string
  default     = "marketing-saas"
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string

  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "Environment must be one of: dev, staging, prod."
  }
}

variable "aws_region" {
  description = "AWS region for deployment"
  type        = string
  default     = "us-west-2"
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# NETWORKING CONFIGURATION
# ─────────────────────────────────────────────────────────────────────────────────────────────

variable "vpc_cidr" {
  description = "CIDR block for the VPC"
  type        = string
  default     = "10.0.0.0/16"
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# EKS CONFIGURATION
# ─────────────────────────────────────────────────────────────────────────────────────────────

variable "eks_cluster_version" {
  description = "Kubernetes version for EKS cluster"
  type        = string
  default     = "1.28"
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# DOMAIN CONFIGURATION
# ─────────────────────────────────────────────────────────────────────────────────────────────

variable "domain_name" {
  description = "Primary domain name for the platform"
  type        = string
}

variable "create_hosted_zone" {
  description = "Whether to create a new Route53 hosted zone"
  type        = bool
  default     = false
}

# ─────────────────────────────────────────────────────────────────────────────────────────────
# FEATURE FLAGS
# ─────────────────────────────────────────────────────────────────────────────────────────────

variable "enable_multi_region" {
  description = "Enable multi-region deployment"
  type        = bool
  default     = false
}

variable "secondary_regions" {
  description = "List of secondary regions for multi-region deployment"
  type        = list(string)
  default     = ["us-east-1", "eu-west-1"]
}
