# ===========================================
# OpenSearch Module Variables (Amazon OpenSearch Service)
# ===========================================

variable "domain_name" {
  description = "Name of the OpenSearch domain"
  type        = string

  validation {
    condition     = can(regex("^[a-z][a-z0-9-]{2,27}$", var.domain_name))
    error_message = "Domain name must start with a lowercase letter, be 3-28 characters, and contain only lowercase letters, numbers, and hyphens."
  }
}

variable "environment" {
  description = "Environment name (dev, staging, prod, production)"
  type        = string

  validation {
    condition     = contains(["dev", "staging", "prod", "production"], var.environment)
    error_message = "Environment must be one of: dev, staging, prod, production."
  }
}

variable "vpc_id" {
  description = "VPC ID where OpenSearch will be deployed"
  type        = string
}

variable "subnet_ids" {
  description = "List of private subnet IDs for OpenSearch nodes (up to 3 for multi-AZ)"
  type        = list(string)

  validation {
    condition     = length(var.subnet_ids) >= 1
    error_message = "At least 1 subnet ID is required."
  }
}

variable "engine_version" {
  description = "OpenSearch engine version (e.g., 2.11)"
  type        = string
  default     = "2.11"
}

# ----------------------------------------------
# Instance Configuration
# ----------------------------------------------

variable "instance_type" {
  description = "Instance type for data nodes (r6g.large.search for prod, t3.small.search for dev)"
  type        = string
  default     = "r6g.large.search"
}

variable "instance_count" {
  description = "Number of data nodes"
  type        = number
  default     = 3

  validation {
    condition     = var.instance_count >= 1
    error_message = "Instance count must be at least 1."
  }
}

variable "master_instance_type" {
  description = "Instance type for dedicated master nodes (production only)"
  type        = string
  default     = "m6g.large.search"
}

variable "master_instance_count" {
  description = "Number of dedicated master nodes (must be odd: 3 or 5)"
  type        = number
  default     = 3

  validation {
    condition     = contains([3, 5], var.master_instance_count)
    error_message = "Master instance count must be 3 or 5."
  }
}

# Warm nodes
variable "enable_warm_nodes" {
  description = "Enable UltraWarm nodes for cost-effective storage of older indices"
  type        = bool
  default     = false
}

variable "warm_instance_type" {
  description = "Instance type for UltraWarm nodes"
  type        = string
  default     = "ultrawarm1.medium.search"
}

variable "warm_instance_count" {
  description = "Number of UltraWarm nodes"
  type        = number
  default     = 2
}

# ----------------------------------------------
# EBS Configuration
# ----------------------------------------------

variable "ebs_volume_size" {
  description = "EBS volume size in GiB per data node"
  type        = number
  default     = 100

  validation {
    condition     = var.ebs_volume_size >= 10 && var.ebs_volume_size <= 16384
    error_message = "EBS volume size must be between 10 and 16384 GiB."
  }
}

variable "ebs_volume_type" {
  description = "EBS volume type (gp3, gp2, io1)"
  type        = string
  default     = "gp3"

  validation {
    condition     = contains(["gp3", "gp2", "io1"], var.ebs_volume_type)
    error_message = "EBS volume type must be gp3, gp2, or io1."
  }
}

variable "ebs_iops" {
  description = "Baseline IOPS for gp3 volumes"
  type        = number
  default     = 3000
}

variable "ebs_throughput" {
  description = "Throughput in MiB/s for gp3 volumes"
  type        = number
  default     = 125
}

# ----------------------------------------------
# Security & Access
# ----------------------------------------------

variable "eks_security_group_id" {
  description = "Security group ID of EKS worker nodes allowed to connect to OpenSearch"
  type        = string
}

variable "additional_security_group_ids" {
  description = "Additional security group IDs allowed to access OpenSearch"
  type        = list(string)
  default     = []
}

variable "kms_key_arn" {
  description = "KMS key ARN for encryption at rest (used when create_kms_key is false)"
  type        = string
  default     = ""
}

variable "create_kms_key" {
  description = "Create a customer-managed KMS key for OpenSearch encryption"
  type        = bool
  default     = true
}

variable "master_user_name" {
  description = "Master user name for OpenSearch fine-grained access control"
  type        = string
  default     = "rideflow-admin"
}

variable "master_user_password" {
  description = "Master user password for OpenSearch (min 8 chars, must include uppercase, lowercase, number, special char)"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.master_user_password) >= 8
    error_message = "Master user password must be at least 8 characters."
  }
}

# ----------------------------------------------
# Custom Endpoint
# ----------------------------------------------

variable "custom_endpoint" {
  description = "Custom endpoint for the OpenSearch domain (e.g., search.rideflow.com)"
  type        = string
  default     = ""
}

variable "custom_endpoint_certificate_arn" {
  description = "ACM certificate ARN for the custom endpoint"
  type        = string
  default     = ""
}

# ----------------------------------------------
# Snapshots
# ----------------------------------------------

variable "automated_snapshot_start_hour" {
  description = "Hour (UTC) during which automated snapshots are taken (0-23)"
  type        = number
  default     = 3

  validation {
    condition     = var.automated_snapshot_start_hour >= 0 && var.automated_snapshot_start_hour <= 23
    error_message = "Automated snapshot start hour must be between 0 and 23."
  }
}

variable "enable_snapshot_to_s3" {
  description = "Create S3 bucket and IAM role for snapshot repository"
  type        = bool
  default     = true
}

# ----------------------------------------------
# Service-Linked Role
# ----------------------------------------------

variable "create_service_linked_role" {
  description = "Create the OpenSearch service-linked role (set to false if it already exists in the account)"
  type        = bool
  default     = false
}

# ----------------------------------------------
# Monitoring
# ----------------------------------------------

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for CloudWatch alarm notifications"
  type        = string
  default     = ""
}

# ----------------------------------------------
# Tags
# ----------------------------------------------

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}
