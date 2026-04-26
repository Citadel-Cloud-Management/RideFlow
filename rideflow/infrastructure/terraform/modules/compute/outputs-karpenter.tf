# ===========================================
# Karpenter and Cost Optimization Outputs
# ===========================================

output "karpenter_controller_role_arn" {
  description = "IAM role ARN for Karpenter controller"
  value       = var.enable_karpenter ? aws_iam_role.karpenter_controller[0].arn : null
}

output "karpenter_instance_profile_name" {
  description = "Instance profile name for Karpenter nodes"
  value       = var.enable_karpenter ? aws_iam_instance_profile.karpenter[0].name : null
}

output "karpenter_interruption_queue_name" {
  description = "SQS queue name for spot interruption handling"
  value       = var.enable_karpenter ? aws_sqs_queue.karpenter_interruption[0].name : null
}

output "karpenter_interruption_queue_arn" {
  description = "SQS queue ARN for spot interruption handling"
  value       = var.enable_karpenter ? aws_sqs_queue.karpenter_interruption[0].arn : null
}

output "cluster_autoscaler_role_arn" {
  description = "IAM role ARN for Cluster Autoscaler"
  value       = var.enable_cluster_autoscaler ? aws_iam_role.cluster_autoscaler[0].arn : null
}

output "spot_node_group_name" {
  description = "Name of the spot node group"
  value       = var.enable_spot_instances && !var.enable_karpenter ? aws_eks_node_group.spot_cost_optimized[0].node_group_name : null
}

output "graviton_node_group_name" {
  description = "Name of the Graviton node group"
  value       = var.enable_graviton_nodes ? aws_eks_node_group.graviton[0].node_group_name : null
}

# Cost estimation outputs
output "cost_optimization_summary" {
  description = "Summary of cost optimization features enabled"
  value = {
    karpenter_enabled         = var.enable_karpenter
    cluster_autoscaler        = var.enable_cluster_autoscaler
    spot_instances            = var.enable_spot_instances
    graviton_nodes            = var.enable_graviton_nodes
    scale_to_zero             = var.enable_scale_to_zero
    estimated_savings         = var.enable_spot_instances ? "60-90% on spot workloads" : "0%"
    graviton_savings          = var.enable_graviton_nodes ? "Up to 40% price-performance" : "0%"
  }
}
