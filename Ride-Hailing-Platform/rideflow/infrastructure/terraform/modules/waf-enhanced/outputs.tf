# ===========================================
# RideFlow Enhanced WAF Module Outputs
# ===========================================

# ===========================================
# WEB ACL
# ===========================================

output "web_acl_id" {
  description = "WAF Web ACL ID"
  value       = aws_wafv2_web_acl.main.id
}

output "web_acl_arn" {
  description = "WAF Web ACL ARN (use for CloudFront web_acl_id)"
  value       = aws_wafv2_web_acl.main.arn
}

output "web_acl_name" {
  description = "WAF Web ACL name"
  value       = aws_wafv2_web_acl.main.name
}

output "web_acl_capacity" {
  description = "WCU (Web ACL Capacity Units) consumed"
  value       = aws_wafv2_web_acl.main.capacity
}

# ===========================================
# IP SETS
# ===========================================

output "allowlist_ip_set_arn" {
  description = "ARN of the allowlist IP set"
  value       = try(aws_wafv2_ip_set.allowlist[0].arn, "")
}

output "blocklist_ip_set_arn" {
  description = "ARN of the blocklist IP set"
  value       = try(aws_wafv2_ip_set.blocklist[0].arn, "")
}

output "allowlist_ipv6_set_arn" {
  description = "ARN of the IPv6 allowlist IP set"
  value       = try(aws_wafv2_ip_set.allowlist_ipv6[0].arn, "")
}

# ===========================================
# LOGGING
# ===========================================

output "log_group_name" {
  description = "CloudWatch log group name for WAF logs"
  value       = try(aws_cloudwatch_log_group.waf[0].name, "")
}

output "log_group_arn" {
  description = "CloudWatch log group ARN for WAF logs"
  value       = try(aws_cloudwatch_log_group.waf[0].arn, "")
}

# ===========================================
# ASSOCIATIONS
# ===========================================

output "associations" {
  description = "Map of WAF associations for REGIONAL resources"
  value = {
    for arn, assoc in aws_wafv2_web_acl_association.main : arn => {
      id           = assoc.id
      resource_arn = assoc.resource_arn
    }
  }
}

# ===========================================
# CLOUDWATCH METRICS
# ===========================================

output "cloudwatch_metrics" {
  description = "CloudWatch metric names for WAF monitoring dashboards"
  value = {
    web_acl            = "${var.resource_prefix}-waf-enhanced"
    global_rate_limit  = "${var.resource_prefix}-global-rate-limit"
    auth_rate_limit    = "${var.resource_prefix}-auth-rate-limit"
    ip_reputation      = "${var.resource_prefix}-ip-reputation"
    common_rules       = "${var.resource_prefix}-common-rules"
    bad_inputs         = "${var.resource_prefix}-bad-inputs"
    sqli               = "${var.resource_prefix}-sqli"
    bot_control        = "${var.resource_prefix}-bot-control"
    geo_block          = "${var.resource_prefix}-geo-block"
    suspicious_headers = "${var.resource_prefix}-suspicious-headers"
    body_size          = "${var.resource_prefix}-body-size"
    ip_allowlist       = "${var.resource_prefix}-ip-allowlist"
    ip_blocklist       = "${var.resource_prefix}-ip-blocklist"
  }
}

# ===========================================
# ALARMS
# ===========================================

output "blocked_requests_alarm_arn" {
  description = "CloudWatch alarm ARN for high blocked request rate"
  value       = try(aws_cloudwatch_metric_alarm.blocked_requests_high[0].arn, "")
}

output "rate_limited_alarm_arn" {
  description = "CloudWatch alarm ARN for rate limiting"
  value       = try(aws_cloudwatch_metric_alarm.rate_limited_high[0].arn, "")
}

output "auth_brute_force_alarm_arn" {
  description = "CloudWatch alarm ARN for auth brute force detection"
  value       = try(aws_cloudwatch_metric_alarm.auth_brute_force[0].arn, "")
}

# ===========================================
# CONFIGURATION SUMMARY
# ===========================================

output "configuration" {
  description = "Summary of WAF configuration for documentation"
  value = {
    scope                    = var.scope
    global_rate_limit        = var.global_rate_limit
    auth_rate_limit          = var.auth_rate_limit
    bot_control_enabled      = var.enable_bot_control
    bot_control_level        = var.bot_control_inspection_level
    logging_enabled          = var.enable_logging
    blocked_countries        = var.blocked_countries
    max_body_size_bytes      = var.max_body_size_bytes
    allowlist_ip_count       = length(var.allowlist_ips)
    blocklist_ip_count       = length(var.blocklist_ips)
    suspicious_pattern_count = length(var.suspicious_header_patterns)
  }
}
