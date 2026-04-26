# ═══════════════════════════════════════════════════════════════════════════════
# ECS SERVICE MODULE - Variables
# ═══════════════════════════════════════════════════════════════════════════════

# ─────────────────────────────────────────────────────────────────────────────
# REQUIRED VARIABLES
# ─────────────────────────────────────────────────────────────────────────────

variable "service_name" {
  description = "Name of the service"
  type        = string
}

variable "environment" {
  description = "Environment name"
  type        = string
}

variable "cluster_id" {
  description = "ECS Cluster ID"
  type        = string
}

variable "cluster_name" {
  description = "ECS Cluster name"
  type        = string
}

variable "vpc_id" {
  description = "VPC ID"
  type        = string
}

variable "subnet_ids" {
  description = "Subnet IDs for the service"
  type        = list(string)
}

variable "security_group_ids" {
  description = "Security group IDs for the service"
  type        = list(string)
}

variable "ecr_repository_url" {
  description = "ECR repository URL"
  type        = string
}

variable "execution_role_arn" {
  description = "Task execution role ARN"
  type        = string
}

variable "task_role_arn" {
  description = "Task role ARN"
  type        = string
}

variable "aws_region" {
  description = "AWS region"
  type        = string
}

# ─────────────────────────────────────────────────────────────────────────────
# CONTAINER CONFIGURATION
# ─────────────────────────────────────────────────────────────────────────────

variable "image_tag" {
  description = "Docker image tag"
  type        = string
  default     = "latest"
}

variable "container_port" {
  description = "Container port"
  type        = number
}

variable "cpu" {
  description = "Fargate CPU units"
  type        = number
  default     = 256
}

variable "memory" {
  description = "Fargate memory in MB"
  type        = number
  default     = 512
}

variable "environment_variables" {
  description = "Environment variables for the container"
  type        = map(string)
  default     = {}
}

variable "secrets" {
  description = "Secrets to inject into the container"
  type = list(object({
    name       = string
    value_from = string
  }))
  default = []
}

# ─────────────────────────────────────────────────────────────────────────────
# HEALTH CHECK
# ─────────────────────────────────────────────────────────────────────────────

variable "health_check_path" {
  description = "Health check path"
  type        = string
  default     = "/health"
}

variable "health_check_interval" {
  description = "Health check interval in seconds"
  type        = number
  default     = 30
}

variable "health_check_timeout" {
  description = "Health check timeout in seconds"
  type        = number
  default     = 5
}

variable "health_check_retries" {
  description = "Health check retries"
  type        = number
  default     = 3
}

variable "health_check_start_period" {
  description = "Health check start period in seconds"
  type        = number
  default     = 60
}

# ─────────────────────────────────────────────────────────────────────────────
# SERVICE CONFIGURATION
# ─────────────────────────────────────────────────────────────────────────────

variable "desired_count" {
  description = "Desired task count"
  type        = number
  default     = 2
}

variable "fargate_base" {
  description = "Base count for Fargate capacity"
  type        = number
  default     = 1
}

variable "fargate_weight" {
  description = "Weight for Fargate capacity"
  type        = number
  default     = 1
}

variable "fargate_spot_weight" {
  description = "Weight for Fargate Spot capacity"
  type        = number
  default     = 3
}

variable "deregistration_delay" {
  description = "Target group deregistration delay"
  type        = number
  default     = 30
}

variable "enable_execute_command" {
  description = "Enable ECS Exec for debugging"
  type        = bool
  default     = false
}

# ─────────────────────────────────────────────────────────────────────────────
# SERVICE DISCOVERY
# ─────────────────────────────────────────────────────────────────────────────

variable "enable_service_discovery" {
  description = "Enable service discovery"
  type        = bool
  default     = true
}

variable "service_discovery_namespace_id" {
  description = "Service Discovery namespace ID"
  type        = string
  default     = null
}

# ─────────────────────────────────────────────────────────────────────────────
# LOAD BALANCER
# ─────────────────────────────────────────────────────────────────────────────

variable "alb_listener_arn" {
  description = "ALB listener ARN"
  type        = string
  default     = null
}

variable "listener_rule_priority" {
  description = "Priority for the listener rule"
  type        = number
  default     = 100
}

variable "path_patterns" {
  description = "Path patterns for ALB routing"
  type        = list(string)
  default     = ["/*"]
}

# ─────────────────────────────────────────────────────────────────────────────
# AUTO SCALING
# ─────────────────────────────────────────────────────────────────────────────

variable "enable_autoscaling" {
  description = "Enable auto scaling"
  type        = bool
  default     = true
}

variable "min_capacity" {
  description = "Minimum task count"
  type        = number
  default     = 1
}

variable "max_capacity" {
  description = "Maximum task count"
  type        = number
  default     = 10
}

variable "cpu_scaling_target" {
  description = "Target CPU utilization for scaling"
  type        = number
  default     = 70
}

variable "memory_scaling_target" {
  description = "Target memory utilization for scaling"
  type        = number
  default     = 80
}

# ─────────────────────────────────────────────────────────────────────────────
# MONITORING
# ─────────────────────────────────────────────────────────────────────────────

variable "log_retention_days" {
  description = "CloudWatch log retention in days"
  type        = number
  default     = 30
}

variable "enable_alarms" {
  description = "Enable CloudWatch alarms"
  type        = bool
  default     = true
}

variable "alarm_sns_topic_arn" {
  description = "SNS topic ARN for alarms"
  type        = string
  default     = null
}

variable "tags" {
  description = "Tags to apply to resources"
  type        = map(string)
  default     = {}
}
