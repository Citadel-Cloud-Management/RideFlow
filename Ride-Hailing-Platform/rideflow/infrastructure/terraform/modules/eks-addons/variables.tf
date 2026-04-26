# ===========================================
# EKS Addons Module Variables
# ===========================================

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "resource_prefix" {
  description = "Prefix for all resource names"
  type        = string
  default     = "rideflow"
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# ---------------------------------------------
# EKS Cluster
# ---------------------------------------------

variable "eks_cluster_name" {
  description = "Name of the EKS cluster"
  type        = string
}

variable "eks_cluster_endpoint" {
  description = "EKS cluster API endpoint"
  type        = string
}

variable "eks_cluster_ca_certificate" {
  description = "Base64-encoded CA certificate for the EKS cluster"
  type        = string
}

variable "eks_cluster_version" {
  description = "Kubernetes version of the EKS cluster"
  type        = string
}

variable "eks_oidc_provider_arn" {
  description = "ARN of the EKS OIDC identity provider"
  type        = string
}

variable "eks_oidc_provider" {
  description = "EKS OIDC provider URL without https:// prefix"
  type        = string
}

# ---------------------------------------------
# Networking
# ---------------------------------------------

variable "vpc_id" {
  description = "VPC ID where the EKS cluster is deployed"
  type        = string
}

variable "private_subnet_ids" {
  description = "List of private subnet IDs for pod networking"
  type        = list(string)
}

# ---------------------------------------------
# Addon Versions
# ---------------------------------------------

variable "vpc_cni_version" {
  description = "Version of the VPC CNI addon (v1.16+ for prefix delegation)"
  type        = string
  default     = "v1.18.5-eksbuild.1"
}

variable "coredns_version" {
  description = "Version of the CoreDNS addon"
  type        = string
  default     = "v1.11.3-eksbuild.2"
}

variable "kube_proxy_version" {
  description = "Version of the kube-proxy addon"
  type        = string
  default     = "v1.29.7-eksbuild.9"
}

variable "ebs_csi_driver_version" {
  description = "Version of the EBS CSI driver addon"
  type        = string
  default     = "v1.37.0-eksbuild.1"
}

# ---------------------------------------------
# Feature Toggles
# ---------------------------------------------

variable "enable_prefix_delegation" {
  description = "Enable VPC CNI prefix delegation for high pod density"
  type        = bool
  default     = true
}

variable "enable_ebs_csi_driver" {
  description = "Enable EBS CSI driver for PersistentVolumes"
  type        = bool
  default     = true
}

variable "enable_load_balancer_controller" {
  description = "Enable AWS Load Balancer Controller for ALB/NLB ingress"
  type        = bool
  default     = true
}

variable "enable_metrics_server" {
  description = "Enable metrics-server for HPA autoscaling"
  type        = bool
  default     = true
}

variable "enable_external_secrets" {
  description = "Enable External Secrets Operator for Secrets Manager sync"
  type        = bool
  default     = true
}

variable "enable_cert_manager" {
  description = "Enable cert-manager for TLS certificate management"
  type        = bool
  default     = true
}

# ---------------------------------------------
# Load Balancer Controller
# ---------------------------------------------

variable "lb_controller_chart_version" {
  description = "Helm chart version for AWS Load Balancer Controller"
  type        = string
  default     = "1.8.4"
}

variable "lb_controller_namespace" {
  description = "Kubernetes namespace for the Load Balancer Controller"
  type        = string
  default     = "kube-system"
}

# ---------------------------------------------
# External Secrets
# ---------------------------------------------

variable "external_secrets_chart_version" {
  description = "Helm chart version for External Secrets Operator"
  type        = string
  default     = "0.10.7"
}

variable "external_secrets_namespace" {
  description = "Kubernetes namespace for External Secrets Operator"
  type        = string
  default     = "external-secrets"
}

# ---------------------------------------------
# Cert Manager
# ---------------------------------------------

variable "cert_manager_chart_version" {
  description = "Helm chart version for cert-manager"
  type        = string
  default     = "1.16.2"
}

variable "cert_manager_namespace" {
  description = "Kubernetes namespace for cert-manager"
  type        = string
  default     = "cert-manager"
}

variable "cert_manager_email" {
  description = "Email address for Let's Encrypt ACME registration"
  type        = string
  default     = "platform@rideflow.com"
}

variable "acm_certificate_arn" {
  description = "ARN of the ACM certificate for TLS (optional, used with ALB)"
  type        = string
  default     = ""
}

# ---------------------------------------------
# CoreDNS
# ---------------------------------------------

variable "coredns_custom_config" {
  description = "Custom CoreDNS ConfigMap entries for service discovery"
  type        = string
  default     = ""
}

# ---------------------------------------------
# Metrics Server
# ---------------------------------------------

variable "metrics_server_chart_version" {
  description = "Helm chart version for metrics-server"
  type        = string
  default     = "3.12.2"
}
