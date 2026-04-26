# ===========================================
# Karpenter Module Outputs
# ===========================================

output "karpenter_controller_role_arn" {
  description = "IAM role ARN for the Karpenter controller"
  value       = aws_iam_role.karpenter_controller.arn
}

output "karpenter_controller_role_name" {
  description = "IAM role name for the Karpenter controller"
  value       = aws_iam_role.karpenter_controller.name
}

output "interruption_queue_name" {
  description = "SQS queue name for spot interruption handling"
  value       = var.enable_interruption_handling ? aws_sqs_queue.karpenter_interruption[0].name : null
}

output "interruption_queue_arn" {
  description = "SQS queue ARN for spot interruption handling"
  value       = var.enable_interruption_handling ? aws_sqs_queue.karpenter_interruption[0].arn : null
}

output "helm_release_status" {
  description = "Status of the Karpenter Helm release"
  value       = helm_release.karpenter.status
}

output "default_node_pool_name" {
  description = "Name of the default Karpenter NodePool"
  value       = "${var.resource_prefix}-default"
}

output "default_ec2_node_class_name" {
  description = "Name of the default EC2NodeClass"
  value       = "${var.resource_prefix}-default"
}

output "karpenter_summary" {
  description = "Summary of Karpenter configuration"
  value = {
    controller_role_arn     = aws_iam_role.karpenter_controller.arn
    instance_types          = var.default_instance_types
    capacity_types          = var.default_capacity_types
    cpu_limit               = var.cpu_limit
    memory_limit_gi         = var.memory_limit_gi
    consolidate_after       = var.consolidate_after
    interruption_handling   = var.enable_interruption_handling
  }
}
