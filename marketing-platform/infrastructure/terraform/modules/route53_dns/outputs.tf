# ===============================================================================
# ROUTE53 DNS MODULE - Outputs
# ===============================================================================

# -------------------------------------------------------------------------------
# HOSTED ZONE
# -------------------------------------------------------------------------------

output "zone_id" {
  description = "The hosted zone ID"
  value       = local.zone_id
}

output "zone_arn" {
  description = "The ARN of the hosted zone"
  value       = var.create_hosted_zone ? aws_route53_zone.main[0].arn : null
}

output "name_servers" {
  description = "Name servers for the hosted zone"
  value       = var.create_hosted_zone ? aws_route53_zone.main[0].name_servers : null
}

output "primary_name_server" {
  description = "Primary name server for the hosted zone"
  value       = var.create_hosted_zone ? aws_route53_zone.main[0].primary_name_server : null
}

# -------------------------------------------------------------------------------
# CLOUDFRONT RECORDS
# -------------------------------------------------------------------------------

output "cloudfront_record_fqdns" {
  description = "FQDNs of CloudFront distribution records"
  value = {
    for k, v in aws_route53_record.cloudfront_a : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# API GATEWAY RECORDS
# -------------------------------------------------------------------------------

output "api_gateway_record_fqdns" {
  description = "FQDNs of API Gateway records"
  value = {
    for k, v in aws_route53_record.api_gateway : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# ALB RECORDS
# -------------------------------------------------------------------------------

output "alb_record_fqdns" {
  description = "FQDNs of ALB records"
  value = {
    for k, v in aws_route53_record.alb : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# CNAME RECORDS
# -------------------------------------------------------------------------------

output "cname_record_fqdns" {
  description = "FQDNs of CNAME records"
  value = {
    for k, v in aws_route53_record.cname : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# A RECORDS
# -------------------------------------------------------------------------------

output "a_record_fqdns" {
  description = "FQDNs of A records"
  value = {
    for k, v in aws_route53_record.a : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# HEALTH CHECKS
# -------------------------------------------------------------------------------

output "http_health_check_ids" {
  description = "IDs of HTTP/HTTPS health checks"
  value = {
    for k, v in aws_route53_health_check.http : k => v.id
  }
}

output "tcp_health_check_ids" {
  description = "IDs of TCP health checks"
  value = {
    for k, v in aws_route53_health_check.tcp : k => v.id
  }
}

output "calculated_health_check_ids" {
  description = "IDs of calculated health checks"
  value = {
    for k, v in aws_route53_health_check.calculated : k => v.id
  }
}

output "cloudwatch_health_check_ids" {
  description = "IDs of CloudWatch metric health checks"
  value = {
    for k, v in aws_route53_health_check.cloudwatch : k => v.id
  }
}

output "all_health_check_ids" {
  description = "All health check IDs"
  value = merge(
    { for k, v in aws_route53_health_check.http : k => v.id },
    { for k, v in aws_route53_health_check.tcp : k => v.id },
    { for k, v in aws_route53_health_check.calculated : k => v.id },
    { for k, v in aws_route53_health_check.cloudwatch : k => v.id }
  )
}

# -------------------------------------------------------------------------------
# HEALTH CHECK ALARMS
# -------------------------------------------------------------------------------

output "health_check_alarm_arns" {
  description = "ARNs of health check CloudWatch alarms"
  value = {
    for k, v in aws_cloudwatch_metric_alarm.health_check : k => v.arn
  }
}

# -------------------------------------------------------------------------------
# FAILOVER RECORDS
# -------------------------------------------------------------------------------

output "failover_primary_fqdns" {
  description = "FQDNs of primary failover records"
  value = {
    for k, v in aws_route53_record.failover_primary : k => v.fqdn
  }
}

output "failover_secondary_fqdns" {
  description = "FQDNs of secondary failover records"
  value = {
    for k, v in aws_route53_record.failover_secondary : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# WEIGHTED RECORDS
# -------------------------------------------------------------------------------

output "weighted_record_fqdns" {
  description = "FQDNs of weighted routing records"
  value = {
    for k, v in aws_route53_record.weighted : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# LATENCY RECORDS
# -------------------------------------------------------------------------------

output "latency_record_fqdns" {
  description = "FQDNs of latency-based routing records"
  value = {
    for k, v in aws_route53_record.latency : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# GEOLOCATION RECORDS
# -------------------------------------------------------------------------------

output "geolocation_record_fqdns" {
  description = "FQDNs of geolocation routing records"
  value = {
    for k, v in aws_route53_record.geolocation : k => v.fqdn
  }
}

# -------------------------------------------------------------------------------
# DNSSEC
# -------------------------------------------------------------------------------

output "dnssec_key_signing_key_id" {
  description = "ID of the DNSSEC key signing key"
  value       = var.enable_dnssec && var.create_hosted_zone ? aws_route53_key_signing_key.main[0].id : null
}

output "dnssec_ds_record" {
  description = "DS record for DNSSEC delegation"
  value       = var.enable_dnssec && var.create_hosted_zone ? aws_route53_key_signing_key.main[0].ds_record : null
}

# -------------------------------------------------------------------------------
# QUERY LOGGING
# -------------------------------------------------------------------------------

output "query_log_id" {
  description = "ID of the query log configuration"
  value       = var.enable_query_logging && var.create_hosted_zone ? aws_route53_query_log.main[0].id : null
}

# -------------------------------------------------------------------------------
# ALL RECORD SUMMARY
# -------------------------------------------------------------------------------

output "record_summary" {
  description = "Summary of all created records"
  value = {
    cloudfront_a_records    = length(aws_route53_record.cloudfront_a)
    cloudfront_aaaa_records = length(aws_route53_record.cloudfront_aaaa)
    api_gateway_records     = length(aws_route53_record.api_gateway)
    alb_records             = length(aws_route53_record.alb)
    cname_records           = length(aws_route53_record.cname)
    a_records               = length(aws_route53_record.a)
    aaaa_records            = length(aws_route53_record.aaaa)
    txt_records             = length(aws_route53_record.txt)
    mx_records              = length(aws_route53_record.mx)
    ns_records              = length(aws_route53_record.ns)
    caa_records             = length(aws_route53_record.caa)
    failover_records        = length(aws_route53_record.failover_primary) * 2
    weighted_records        = length(aws_route53_record.weighted)
    latency_records         = length(aws_route53_record.latency)
    geolocation_records     = length(aws_route53_record.geolocation)
  }
}
