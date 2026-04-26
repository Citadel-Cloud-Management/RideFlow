#------------------------------------------------------------------------------
# WAF & Shield Module - Outputs
# Terraform module for AWS WAF and Shield Advanced protection
#------------------------------------------------------------------------------

#------------------------------------------------------------------------------
# CloudFront WAF Outputs
#------------------------------------------------------------------------------

output "cloudfront_web_acl_arn" {
  description = "ARN of the CloudFront WAF Web ACL (use this to associate with CloudFront distributions)"
  value       = aws_wafv2_web_acl.cloudfront.arn
}

output "cloudfront_web_acl_id" {
  description = "ID of the CloudFront WAF Web ACL"
  value       = aws_wafv2_web_acl.cloudfront.id
}

output "cloudfront_web_acl_name" {
  description = "Name of the CloudFront WAF Web ACL"
  value       = aws_wafv2_web_acl.cloudfront.name
}

output "cloudfront_web_acl_capacity" {
  description = "Capacity units used by the CloudFront WAF Web ACL"
  value       = aws_wafv2_web_acl.cloudfront.capacity
}

#------------------------------------------------------------------------------
# Regional WAF Outputs
#------------------------------------------------------------------------------

output "regional_web_acl_arn" {
  description = "ARN of the Regional WAF Web ACL (use this to associate with API Gateway, ALB, etc.)"
  value       = aws_wafv2_web_acl.regional.arn
}

output "regional_web_acl_id" {
  description = "ID of the Regional WAF Web ACL"
  value       = aws_wafv2_web_acl.regional.id
}

output "regional_web_acl_name" {
  description = "Name of the Regional WAF Web ACL"
  value       = aws_wafv2_web_acl.regional.name
}

output "regional_web_acl_capacity" {
  description = "Capacity units used by the Regional WAF Web ACL"
  value       = aws_wafv2_web_acl.regional.capacity
}

#------------------------------------------------------------------------------
# IP Set Outputs
#------------------------------------------------------------------------------

output "cloudfront_block_ip_set_arn" {
  description = "ARN of the CloudFront IP block set"
  value       = length(aws_wafv2_ip_set.cloudfront_block_list) > 0 ? aws_wafv2_ip_set.cloudfront_block_list[0].arn : null
}

output "cloudfront_allow_ip_set_arn" {
  description = "ARN of the CloudFront IP allow set"
  value       = length(aws_wafv2_ip_set.cloudfront_allow_list) > 0 ? aws_wafv2_ip_set.cloudfront_allow_list[0].arn : null
}

output "regional_block_ip_set_arn" {
  description = "ARN of the Regional IP block set"
  value       = length(aws_wafv2_ip_set.regional_block_list) > 0 ? aws_wafv2_ip_set.regional_block_list[0].arn : null
}

output "regional_allow_ip_set_arn" {
  description = "ARN of the Regional IP allow set"
  value       = length(aws_wafv2_ip_set.regional_allow_list) > 0 ? aws_wafv2_ip_set.regional_allow_list[0].arn : null
}

#------------------------------------------------------------------------------
# Logging Outputs
#------------------------------------------------------------------------------

output "cloudfront_waf_log_group_name" {
  description = "Name of the CloudWatch Log Group for CloudFront WAF logs"
  value       = var.enable_logging ? aws_cloudwatch_log_group.cloudfront_waf[0].name : null
}

output "cloudfront_waf_log_group_arn" {
  description = "ARN of the CloudWatch Log Group for CloudFront WAF logs"
  value       = var.enable_logging ? aws_cloudwatch_log_group.cloudfront_waf[0].arn : null
}

output "regional_waf_log_group_name" {
  description = "Name of the CloudWatch Log Group for Regional WAF logs"
  value       = var.enable_logging ? aws_cloudwatch_log_group.regional_waf[0].name : null
}

output "regional_waf_log_group_arn" {
  description = "ARN of the CloudWatch Log Group for Regional WAF logs"
  value       = var.enable_logging ? aws_cloudwatch_log_group.regional_waf[0].arn : null
}

#------------------------------------------------------------------------------
# Shield Advanced Outputs
#------------------------------------------------------------------------------

output "shield_subscription_id" {
  description = "ID of the Shield Advanced subscription"
  value       = var.enable_shield_advanced ? aws_shield_subscription.main[0].id : null
}

output "shield_cloudfront_protection_id" {
  description = "ID of the Shield Advanced protection for CloudFront WAF"
  value       = var.enable_shield_advanced ? aws_shield_protection.cloudfront_waf[0].id : null
}

output "shield_regional_protection_id" {
  description = "ID of the Shield Advanced protection for Regional WAF"
  value       = var.enable_shield_advanced ? aws_shield_protection.regional_waf[0].id : null
}

output "shield_protection_group_id" {
  description = "ID of the Shield Advanced protection group"
  value       = var.enable_shield_advanced ? aws_shield_protection_group.main[0].protection_group_id : null
}

#------------------------------------------------------------------------------
# Configuration Summary
#------------------------------------------------------------------------------

output "waf_configuration_summary" {
  description = "Summary of enabled WAF protections"
  value = {
    rate_limiting_enabled   = var.enable_rate_limiting
    rate_limit              = var.rate_limit
    sql_injection_enabled   = var.enable_sql_injection
    xss_enabled             = var.enable_xss
    geo_blocking_enabled    = var.enable_geo_blocking
    blocked_countries       = var.blocked_countries
    ip_reputation_enabled   = var.enable_ip_reputation
    common_rule_set_enabled = var.enable_common_rule_set
    known_bad_inputs_enabled = var.enable_known_bad_inputs
    shield_advanced_enabled = var.enable_shield_advanced
    logging_enabled         = var.enable_logging
    custom_block_ips_count  = length(var.custom_ip_block_list)
    custom_allow_ips_count  = length(var.custom_ip_allow_list)
  }
}
