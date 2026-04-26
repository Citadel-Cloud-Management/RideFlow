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
  description = "VPC ID"
  type        = string
}

variable "database_subnet_ids" {
  description = "Database subnet IDs"
  type        = list(string)
}

variable "database_security_group_id" {
  description = "Database security group ID"
  type        = string
}

variable "postgres_admin_login" {
  description = "PostgreSQL admin username"
  type        = string
}

variable "postgres_instance_class" {
  description = "RDS instance class"
  type        = string
}

variable "postgres_allocated_storage" {
  description = "Allocated storage in GB"
  type        = number
}

variable "documentdb_instance_class" {
  description = "DocumentDB instance class"
  type        = string
}

variable "documentdb_instance_count" {
  description = "Number of DocumentDB instances"
  type        = number
}

variable "secrets_manager_arn" {
  description = "Secrets Manager ARN"
  type        = string
}

variable "postgres_engine_version" {
  description = "PostgreSQL engine version"
  type        = string
  default     = "15.4"
}

variable "postgres_family" {
  description = "PostgreSQL parameter group family"
  type        = string
  default     = "postgres15"
}

variable "postgres_db_name" {
  description = "PostgreSQL database name"
  type        = string
  default     = "rideflow"
}

variable "documentdb_engine_version" {
  description = "DocumentDB engine version"
  type        = string
  default     = "5.0.0"
}

variable "documentdb_family" {
  description = "DocumentDB parameter group family"
  type        = string
  default     = "docdb5.0"
}

variable "documentdb_admin_login" {
  description = "DocumentDB admin username"
  type        = string
  default     = "rideflow_admin"
}
