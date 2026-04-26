# ===========================================
# EKS Addons Module Outputs
# ===========================================

# ---------------------------------------------
# Managed Addon Status
# ---------------------------------------------

output "vpc_cni_addon_version" {
  description = "Installed VPC CNI addon version"
  value       = aws_eks_addon.vpc_cni.addon_version
}

output "coredns_addon_version" {
  description = "Installed CoreDNS addon version"
  value       = aws_eks_addon.coredns.addon_version
}

output "kube_proxy_addon_version" {
  description = "Installed kube-proxy addon version"
  value       = aws_eks_addon.kube_proxy.addon_version
}

output "ebs_csi_driver_addon_version" {
  description = "Installed EBS CSI driver addon version"
  value       = var.enable_ebs_csi_driver ? aws_eks_addon.ebs_csi_driver[0].addon_version : null
}

# ---------------------------------------------
# IRSA Role ARNs
# ---------------------------------------------

output "ebs_csi_driver_role_arn" {
  description = "IAM role ARN for the EBS CSI driver"
  value       = var.enable_ebs_csi_driver ? aws_iam_role.ebs_csi_driver[0].arn : null
}

output "lb_controller_role_arn" {
  description = "IAM role ARN for the AWS Load Balancer Controller"
  value       = var.enable_load_balancer_controller ? aws_iam_role.lb_controller[0].arn : null
}

output "external_secrets_role_arn" {
  description = "IAM role ARN for the External Secrets Operator"
  value       = var.enable_external_secrets ? aws_iam_role.external_secrets[0].arn : null
}

output "cert_manager_role_arn" {
  description = "IAM role ARN for cert-manager"
  value       = var.enable_cert_manager ? aws_iam_role.cert_manager[0].arn : null
}

# ---------------------------------------------
# Helm Release Status
# ---------------------------------------------

output "lb_controller_status" {
  description = "Status of the AWS Load Balancer Controller Helm release"
  value       = var.enable_load_balancer_controller ? helm_release.lb_controller[0].status : null
}

output "metrics_server_status" {
  description = "Status of the metrics-server Helm release"
  value       = var.enable_metrics_server ? helm_release.metrics_server[0].status : null
}

output "external_secrets_status" {
  description = "Status of the External Secrets Operator Helm release"
  value       = var.enable_external_secrets ? helm_release.external_secrets[0].status : null
}

output "cert_manager_status" {
  description = "Status of the cert-manager Helm release"
  value       = var.enable_cert_manager ? helm_release.cert_manager[0].status : null
}

# ---------------------------------------------
# Cluster Secret Store
# ---------------------------------------------

output "cluster_secret_store_name" {
  description = "Name of the ClusterSecretStore for AWS Secrets Manager"
  value       = var.enable_external_secrets ? "${var.resource_prefix}-aws-secrets-manager" : null
}

# ---------------------------------------------
# Summary
# ---------------------------------------------

output "addons_summary" {
  description = "Summary of installed EKS addons and controllers"
  value = {
    vpc_cni                 = aws_eks_addon.vpc_cni.addon_version
    coredns                 = aws_eks_addon.coredns.addon_version
    kube_proxy              = aws_eks_addon.kube_proxy.addon_version
    ebs_csi_driver          = var.enable_ebs_csi_driver
    load_balancer_controller = var.enable_load_balancer_controller
    metrics_server          = var.enable_metrics_server
    external_secrets        = var.enable_external_secrets
    cert_manager            = var.enable_cert_manager
    prefix_delegation       = var.enable_prefix_delegation
  }
}
