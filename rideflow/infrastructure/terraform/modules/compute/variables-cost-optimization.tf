# ===========================================
# Cost Optimization Variables for Compute Module
# ===========================================

# ===========================================
# Karpenter Configuration
# ===========================================

variable "enable_karpenter" {
  description = "Enable Karpenter for dynamic node provisioning"
  type        = bool
  default     = true
}

variable "enable_cluster_autoscaler" {
  description = "Enable Cluster Autoscaler (alternative to Karpenter)"
  type        = bool
  default     = false
}

# ===========================================
# Spot Instance Configuration
# ===========================================

variable "spot_instance_types" {
  description = "Instance types for spot node groups (diverse for better availability)"
  type        = list(string)
  default     = [
    "m5.large",
    "m5a.large",
    "m5n.large",
    "m6i.large",
    "m6a.large",
    "c5.large",
    "c5a.large",
    "c6i.large"
  ]
}

variable "spot_desired_capacity" {
  description = "Desired capacity for spot node group"
  type        = number
  default     = 2
}

variable "spot_max_size" {
  description = "Maximum size for spot node group"
  type        = number
  default     = 10
}

# ===========================================
# Graviton (ARM64) Configuration
# ===========================================

variable "enable_graviton_nodes" {
  description = "Enable Graviton (ARM64) nodes for cost savings"
  type        = bool
  default     = true
}

variable "graviton_instance_types" {
  description = "Instance types for Graviton node groups"
  type        = list(string)
  default     = [
    "m6g.medium",
    "m6g.large",
    "m7g.medium",
    "m7g.large",
    "c6g.medium",
    "c6g.large",
    "c7g.medium",
    "c7g.large"
  ]
}

variable "graviton_desired_capacity" {
  description = "Desired capacity for Graviton node group"
  type        = number
  default     = 1
}

variable "graviton_max_size" {
  description = "Maximum size for Graviton node group"
  type        = number
  default     = 5
}

variable "graviton_use_spot" {
  description = "Use spot instances for Graviton nodes"
  type        = bool
  default     = true
}

# ===========================================
# Scale-to-Zero Configuration
# ===========================================

variable "enable_scale_to_zero" {
  description = "Enable scale-to-zero for non-critical workloads"
  type        = bool
  default     = true
}

variable "scale_down_delay_after_add" {
  description = "Time to wait after node addition before considering scale down"
  type        = string
  default     = "10m"
}

variable "scale_down_unneeded_time" {
  description = "Time a node should be unneeded before scale down"
  type        = string
  default     = "5m"
}

variable "scale_down_utilization_threshold" {
  description = "Node utilization threshold below which it can be scaled down"
  type        = number
  default     = 0.5
}

# ===========================================
# Cost Allocation Tags
# ===========================================

variable "cost_center" {
  description = "Cost center for billing allocation"
  type        = string
  default     = "rideflow-compute"
}

variable "cost_environment" {
  description = "Environment for cost tracking"
  type        = string
  default     = ""
}
