# ===========================================
# Cache Module Variables (AWS ElastiCache)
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

variable "cache_subnet_ids" {
  description = "IDs of cache subnets"
  type        = list(string)
}

variable "cache_security_group_id" {
  description = "ID of cache security group"
  type        = string
}

variable "elasticache_node_type" {
  description = "Node type for ElastiCache"
  type        = string
}

variable "elasticache_num_cache_nodes" {
  description = "Number of cache nodes"
  type        = number
}

variable "secrets_manager_arn" {
  description = "ARN of Secrets Manager"
  type        = string
}

variable "redis_engine_version" {
  description = "Redis engine version"
  type        = string
  default     = "7.0"
}

variable "redis_family" {
  description = "Redis parameter group family"
  type        = string
  default     = "redis7"
}
