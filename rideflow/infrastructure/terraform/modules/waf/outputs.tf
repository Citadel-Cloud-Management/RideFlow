# ===========================================
# RideFlow WAF Module Outputs
# ===========================================

# ===========================================
# WEB ACL
# ===========================================

output "web_acl_id" {
  description = "ID of the WAF Web ACL"
  value       = aws_wafv2_web_acl.main.id
}

output "web_acl_arn" {
  description = "ARN of the WAF Web ACL"
  value       = aws_wafv2_web_acl.main.arn
}

output "web_acl_name" {
  description = "Name of the WAF Web ACL"
  value       = aws_wafv2_web_acl.main.name
}

output "web_acl_capacity" {
  description = "Capacity units consumed by the Web ACL"
  value       = aws_wafv2_web_acl.main.capacity
}

# ===========================================
# IP SETS
# ===========================================

output "whitelist_ip_set_id" {
  description = "ID of the whitelist IP set"
  value       = try(aws_wafv2_ip_set.whitelist[0].id, "")
}

output "whitelist_ip_set_arn" {
  description = "ARN of the whitelist IP set"
  value       = try(aws_wafv2_ip_set.whitelist[0].arn, "")
}

output "blacklist_ip_set_id" {
  description = "ID of the blacklist IP set"
  value       = try(aws_wafv2_ip_set.blacklist[0].id, "")
}

output "blacklist_ip_set_arn" {
  description = "ARN of the blacklist IP set"
  value       = try(aws_wafv2_ip_set.blacklist[0].arn, "")
}

# ===========================================
# LOGGING
# ===========================================

output "log_group_name" {
  description = "Name of the CloudWatch log group for WAF logs"
  value       = try(aws_cloudwatch_log_group.waf[0].name, "")
}

output "log_group_arn" {
  description = "ARN of the CloudWatch log group for WAF logs"
  value       = try(aws_cloudwatch_log_group.waf[0].arn, "")
}

# ===========================================
# ASSOCIATIONS
# ===========================================

output "associations" {
  description = "Map of resource associations"
  value = {
    for arn, assoc in aws_wafv2_web_acl_association.main : arn => {
      id           = assoc.id
      resource_arn = assoc.resource_arn
      web_acl_arn  = assoc.web_acl_arn
    }
  }
}

# ===========================================
# CLOUDWATCH METRICS
# ===========================================

output "cloudwatch_metrics" {
  description = "CloudWatch metric names for monitoring"
  value = {
    all_requests       = "${var.resource_prefix}-waf"
    rate_limit         = "${var.resource_prefix}-rate-limit"
    ip_reputation      = "${var.resource_prefix}-ip-reputation"
    common_rules       = "${var.resource_prefix}-common-rules"
    bad_inputs         = "${var.resource_prefix}-bad-inputs"
    sqli               = "${var.resource_prefix}-sqli"
    linux              = "${var.resource_prefix}-linux"
    bot_control        = "${var.resource_prefix}-bot-control"
    geo_block          = "${var.resource_prefix}-geo-block"
    ip_whitelist       = "${var.resource_prefix}-ip-whitelist"
    ip_blacklist       = "${var.resource_prefix}-ip-blacklist"
    size_constraint    = "${var.resource_prefix}-size-constraint"
  }
}

# ===========================================
# ALARMS
# ===========================================

output "blocked_requests_alarm_arn" {
  description = "ARN of the blocked requests CloudWatch alarm"
  value       = aws_cloudwatch_metric_alarm.blocked_requests.arn
}

output "rate_limited_alarm_arn" {
  description = "ARN of the rate limited requests CloudWatch alarm"
  value       = aws_cloudwatch_metric_alarm.rate_limited_requests.arn
}

# ===========================================
# CONFIGURATION SUMMARY
# ===========================================

output "configuration" {
  description = "Summary of WAF configuration"
  value = {
    scope                 = var.scope
    rate_limit            = var.rate_limit
    bot_control_enabled   = var.enable_bot_control
    logging_enabled       = var.enable_logging
    blocked_countries     = var.blocked_countries
    whitelisted_ip_count  = length(var.whitelisted_ips)
    blacklisted_ip_count  = length(var.blacklisted_ips)
    max_request_body_size = var.max_request_body_size
  }
}
