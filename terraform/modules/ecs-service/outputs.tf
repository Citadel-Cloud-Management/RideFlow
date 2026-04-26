# ═══════════════════════════════════════════════════════════════════════════════
# ECS SERVICE MODULE - Outputs
# ═══════════════════════════════════════════════════════════════════════════════

output "service_id" {
  description = "ECS Service ID"
  value       = aws_ecs_service.service.id
}

output "service_name" {
  description = "ECS Service name"
  value       = aws_ecs_service.service.name
}

output "task_definition_arn" {
  description = "Task definition ARN"
  value       = aws_ecs_task_definition.service.arn
}

output "task_definition_family" {
  description = "Task definition family"
  value       = aws_ecs_task_definition.service.family
}

output "target_group_arn" {
  description = "ALB target group ARN"
  value       = aws_lb_target_group.service.arn
}

output "target_group_name" {
  description = "ALB target group name"
  value       = aws_lb_target_group.service.name
}

output "log_group_name" {
  description = "CloudWatch log group name"
  value       = aws_cloudwatch_log_group.service.name
}

output "service_discovery_arn" {
  description = "Service discovery ARN"
  value       = var.enable_service_discovery ? aws_service_discovery_service.service[0].arn : null
}

output "service_discovery_name" {
  description = "Service discovery name"
  value       = var.enable_service_discovery ? aws_service_discovery_service.service[0].name : null
}
