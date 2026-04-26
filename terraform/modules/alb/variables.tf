# ═══════════════════════════════════════════════════════════════════════════════
# ALB MODULE - Variables
# ═══════════════════════════════════════════════════════════════════════════════

variable "name_prefix" {
  description = "Prefix for resource names"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID"
  type        = string
}

variable "public_subnet_ids" {
  description = "Public subnet IDs for ALB"
  type        = list(string)
}

variable "certificate_arn" {
  description = "ACM certificate ARN for HTTPS"
  type        = string
}

variable "log_retention_days" {
  description = "S3 log retention in days"
  type        = number
  default     = 30
}

variable "elb_account_id" {
  description = "ELB account ID for the region (for S3 bucket policy)"
  type        = string
  default     = "127311923021" # us-east-1
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
  default     = {}
}
