# ===========================================
# RideFlow DNS Module Outputs
# ===========================================

# ===========================================
# HOSTED ZONE
# ===========================================

output "zone_id" {
  description = "Route53 hosted zone ID"
  value       = local.zone_id
}

output "zone_name_servers" {
  description = "Name servers for the hosted zone (delegate these at your registrar)"
  value       = var.create_hosted_zone ? aws_route53_zone.main[0].name_servers : []
}

# ===========================================
# RECORD FQDNS
# ===========================================

output "root_fqdn" {
  description = "Root domain FQDN"
  value       = local.domain_name
}

output "api_fqdn" {
  description = "API subdomain FQDN"
  value       = local.api_fqdn
}

output "admin_fqdn" {
  description = "Admin subdomain FQDN"
  value       = local.admin_fqdn
}

output "wildcard_fqdn" {
  description = "Wildcard subdomain FQDN"
  value       = "*.${local.domain_name}"
}

# ===========================================
# HEALTH CHECK
# ===========================================

output "api_health_check_id" {
  description = "Route53 health check ID for the API endpoint"
  value       = try(aws_route53_health_check.api[0].id, "")
}

output "api_health_alarm_arn" {
  description = "CloudWatch alarm ARN for API health check"
  value       = try(aws_cloudwatch_metric_alarm.api_health[0].arn, "")
}

# ===========================================
# ACM VALIDATION
# ===========================================

output "acm_validation_record_fqdns" {
  description = "FQDNs of the ACM validation records created"
  value       = { for k, r in aws_route53_record.acm_validation : k => r.fqdn }
}
