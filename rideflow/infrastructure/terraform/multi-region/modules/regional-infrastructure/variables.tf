# ===========================================
# Regional Infrastructure Variables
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
  description = "Tags to apply"
  type        = map(string)
}

variable "aws_region" {
  description = "AWS region"
  type        = string
}

variable "is_primary" {
  description = "Is this the primary region"
  type        = bool
  default     = true
}
