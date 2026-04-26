# ===========================================
# MSK Module Variables (Amazon Managed Streaming for Apache Kafka)
# ===========================================

variable "cluster_name" {
  description = "Name of the MSK cluster"
  type        = string

  validation {
    condition     = can(regex("^[a-zA-Z0-9-]+$", var.cluster_name))
    error_message = "Cluster name must contain only alphanumeric characters and hyphens."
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
  description = "VPC ID where the MSK cluster will be deployed"
  type        = string
}

variable "subnet_ids" {
  description = "List of private subnet IDs for MSK brokers (one per AZ, minimum 3)"
  type        = list(string)

  validation {
    condition     = length(var.subnet_ids) >= 2
    error_message = "At least 2 subnet IDs are required for MSK broker placement."
  }
}

variable "kafka_version" {
  description = "Apache Kafka version for the MSK cluster"
  type        = string
  default     = "3.5.1"
}

variable "instance_type" {
  description = "EC2 instance type for MSK brokers (kafka.m5.large for prod, kafka.t3.small for dev)"
  type        = string
  default     = "kafka.m5.large"
}

variable "broker_count" {
  description = "Number of broker nodes in the MSK cluster (must be multiple of AZs)"
  type        = number
  default     = 3

  validation {
    condition     = var.broker_count >= 2
    error_message = "Broker count must be at least 2."
  }
}

variable "ebs_volume_size" {
  description = "EBS volume size in GiB per broker"
  type        = number
  default     = 100

  validation {
    condition     = var.ebs_volume_size >= 1 && var.ebs_volume_size <= 16384
    error_message = "EBS volume size must be between 1 and 16384 GiB."
  }
}

variable "ebs_volume_max_size" {
  description = "Maximum EBS volume size in GiB for storage autoscaling"
  type        = number
  default     = 500
}

variable "enable_storage_autoscaling" {
  description = "Enable EBS storage autoscaling for MSK brokers"
  type        = bool
  default     = true
}

variable "storage_autoscaling_target_percentage" {
  description = "Target storage utilization percentage for autoscaling"
  type        = number
  default     = 70

  validation {
    condition     = var.storage_autoscaling_target_percentage >= 10 && var.storage_autoscaling_target_percentage <= 90
    error_message = "Storage autoscaling target must be between 10 and 90 percent."
  }
}

variable "eks_security_group_id" {
  description = "Security group ID of EKS worker nodes allowed to connect to MSK"
  type        = string
}

variable "kms_key_arn" {
  description = "KMS key ARN for encryption at rest (used when create_kms_key is false)"
  type        = string
  default     = ""
}

variable "create_kms_key" {
  description = "Create a customer-managed KMS key for MSK encryption"
  type        = bool
  default     = true
}

variable "default_log_retention_hours" {
  description = "Default log retention period in hours for Kafka topics"
  type        = number
  default     = 168

  validation {
    condition     = var.default_log_retention_hours >= 1
    error_message = "Log retention hours must be at least 1."
  }
}

variable "sasl_scram_username" {
  description = "Username for SASL/SCRAM authentication"
  type        = string
  default     = "rideflow-kafka-admin"
}

variable "sasl_scram_password" {
  description = "Password for SASL/SCRAM authentication (minimum 12 characters)"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.sasl_scram_password) >= 12
    error_message = "SASL/SCRAM password must be at least 12 characters."
  }
}

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for CloudWatch alarm notifications"
  type        = string
  default     = ""
}

variable "create_topics" {
  description = "Create Kafka topics via null_resource provisioners (requires kafka-topics CLI)"
  type        = bool
  default     = false
}

variable "create_dlq_topics" {
  description = "Create dead letter queue topics for each main topic"
  type        = bool
  default     = true
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}
