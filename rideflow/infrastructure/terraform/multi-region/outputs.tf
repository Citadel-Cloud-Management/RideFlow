# ===========================================
# Multi-Region Outputs
# ===========================================

output "primary_region_info" {
  description = "Primary region infrastructure info"
  value = {
    region    = var.primary_region
    vpc_id    = module.primary_region.vpc_id
    alb_dns   = module.primary_region.alb_dns_name
  }
}

output "secondary_region_info" {
  description = "Secondary region infrastructure info"
  value = {
    region    = var.secondary_region
    vpc_id    = module.secondary_region.vpc_id
    alb_dns   = module.secondary_region.alb_dns_name
  }
}
