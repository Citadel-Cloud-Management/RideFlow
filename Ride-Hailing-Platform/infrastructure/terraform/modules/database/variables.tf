# ===========================================
# Database Module Variables (AWS RDS + DocumentDB)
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

variable "database_subnet_ids" {
  description = "IDs of database subnets"
  type        = list(string)
}

variable "database_security_group_id" {
  description = "ID of database security group"
  type        = string
}

variable "secrets_manager_arn" {
  description = "ARN of Secrets Manager"
  type        = string
}

variable "postgres_admin_login" {
  description = "Administrator username for PostgreSQL"
  type        = string
}

variable "postgres_instance_class" {
  description = "Instance class for RDS PostgreSQL"
  type        = string
}

variable "postgres_storage_gb" {
  description = "Storage size in GB"
  type        = number
}
