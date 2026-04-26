# ===========================================
# Aurora Serverless v2 Variables
# Cost-Optimized Database Configuration
# ===========================================

variable "use_aurora_serverless" {
  description = "Use Aurora Serverless v2 instead of provisioned RDS"
  type        = bool
  default     = true
}

variable "aurora_min_capacity" {
  description = "Minimum ACU capacity for Aurora Serverless v2 (0.5 - 128)"
  type        = number
  default     = 0.5
}

variable "aurora_max_capacity" {
  description = "Maximum ACU capacity for Aurora Serverless v2 (0.5 - 128)"
  type        = number
  default     = 4
}

variable "aurora_instance_count" {
  description = "Number of Aurora Serverless v2 instances"
  type        = number
  default     = 1
}

variable "enable_auto_pause" {
  description = "Enable auto-pause for dev/staging databases during off-hours"
  type        = bool
  default     = true
}

variable "db_subnet_group_name" {
  description = "DB subnet group name"
  type        = string
  default     = ""
}

variable "kms_key_arn" {
  description = "KMS key ARN for encryption"
  type        = string
  default     = ""
}

variable "postgres_max_allocated_storage" {
  description = "Maximum allocated storage in GB for auto-scaling"
  type        = number
  default     = 200
}
