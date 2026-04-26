# ===========================================
# Multi-Region Variables
# ===========================================

variable "project_name" {
  description = "Project name"
  type        = string
  default     = "rideflow"
}

variable "environment" {
  description = "Environment name"
  type        = string
  default     = "prod"
}

variable "aws_account_id" {
  description = "AWS Account ID"
  type        = string
  default     = "992382449461"
}

variable "primary_region" {
  description = "Primary AWS region"
  type        = string
  default     = "us-east-1"
}

variable "secondary_region" {
  description = "Secondary AWS region for failover"
  type        = string
  default     = "us-west-2"
}
