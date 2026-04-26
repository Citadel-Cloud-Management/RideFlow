###############################################################################
# CloudFront CDN Module - Outputs
# RideFlow Marketing Platform
###############################################################################

###############################################################################
# CloudFront Distribution Outputs
###############################################################################

output "distribution_id" {
  description = "The ID of the CloudFront distribution"
  value       = aws_cloudfront_distribution.main.id
}

output "distribution_arn" {
  description = "The ARN of the CloudFront distribution"
  value       = aws_cloudfront_distribution.main.arn
}

output "distribution_domain" {
  description = "The domain name of the CloudFront distribution"
  value       = aws_cloudfront_distribution.main.domain_name
}

output "hosted_zone_id" {
  description = "The CloudFront Route 53 zone ID for alias records"
  value       = aws_cloudfront_distribution.main.hosted_zone_id
}

###############################################################################
# Additional Distribution Information
###############################################################################

output "distribution_status" {
  description = "The current status of the CloudFront distribution"
  value       = aws_cloudfront_distribution.main.status
}

output "distribution_etag" {
  description = "The current version of the distribution's information"
  value       = aws_cloudfront_distribution.main.etag
}

output "distribution_last_modified_time" {
  description = "The date and time the distribution was last modified"
  value       = aws_cloudfront_distribution.main.last_modified_time
}

###############################################################################
# Origin Access Control Outputs
###############################################################################

output "content_oac_id" {
  description = "The ID of the Origin Access Control for content bucket"
  value       = aws_cloudfront_origin_access_control.content.id
}

output "assets_oac_id" {
  description = "The ID of the Origin Access Control for assets bucket"
  value       = aws_cloudfront_origin_access_control.assets.id
}

###############################################################################
# Cache Policy Outputs
###############################################################################

output "assets_cache_policy_id" {
  description = "The ID of the cache policy for static assets"
  value       = aws_cloudfront_cache_policy.assets.id
}

output "content_cache_policy_id" {
  description = "The ID of the cache policy for content"
  value       = aws_cloudfront_cache_policy.content.id
}

output "api_cache_policy_id" {
  description = "The ID of the cache policy for API"
  value       = aws_cloudfront_cache_policy.api.id
}

###############################################################################
# Origin Request Policy Outputs
###############################################################################

output "api_origin_request_policy_id" {
  description = "The ID of the origin request policy for API"
  value       = aws_cloudfront_origin_request_policy.api.id
}

output "s3_origin_request_policy_id" {
  description = "The ID of the origin request policy for S3"
  value       = aws_cloudfront_origin_request_policy.s3.id
}

###############################################################################
# Response Headers Policy Output
###############################################################################

output "security_headers_policy_id" {
  description = "The ID of the response headers policy"
  value       = aws_cloudfront_response_headers_policy.security.id
}

###############################################################################
# S3 Bucket Policy Documents for OAC
###############################################################################

output "content_bucket_policy_json" {
  description = "JSON policy document for content bucket to allow CloudFront OAC access"
  value       = data.aws_iam_policy_document.content_bucket.json
}

output "assets_bucket_policy_json" {
  description = "JSON policy document for assets bucket to allow CloudFront OAC access"
  value       = data.aws_iam_policy_document.assets_bucket.json
}

###############################################################################
# Logging Bucket Outputs
###############################################################################

output "logs_bucket_id" {
  description = "The ID of the S3 bucket for CloudFront logs"
  value       = var.enable_logging ? aws_s3_bucket.logs[0].id : null
}

output "logs_bucket_arn" {
  description = "The ARN of the S3 bucket for CloudFront logs"
  value       = var.enable_logging ? aws_s3_bucket.logs[0].arn : null
}

output "logs_bucket_domain" {
  description = "The domain name of the S3 bucket for CloudFront logs"
  value       = var.enable_logging ? aws_s3_bucket.logs[0].bucket_domain_name : null
}

###############################################################################
# CloudFront Function Outputs
###############################################################################

output "url_rewrite_function_arn" {
  description = "The ARN of the URL rewrite CloudFront function"
  value       = var.enable_url_rewrite_function ? aws_cloudfront_function.url_rewrite[0].arn : null
}

output "url_rewrite_function_status" {
  description = "The status of the URL rewrite CloudFront function"
  value       = var.enable_url_rewrite_function ? aws_cloudfront_function.url_rewrite[0].status : null
}

###############################################################################
# CloudWatch Alarm Outputs
###############################################################################

output "alarm_4xx_arn" {
  description = "The ARN of the 4xx error rate CloudWatch alarm"
  value       = var.enable_monitoring ? aws_cloudwatch_metric_alarm.high_4xx_errors[0].arn : null
}

output "alarm_5xx_arn" {
  description = "The ARN of the 5xx error rate CloudWatch alarm"
  value       = var.enable_monitoring ? aws_cloudwatch_metric_alarm.high_5xx_errors[0].arn : null
}

output "alarm_latency_arn" {
  description = "The ARN of the origin latency CloudWatch alarm"
  value       = var.enable_monitoring ? aws_cloudwatch_metric_alarm.origin_latency[0].arn : null
}

###############################################################################
# DNS Configuration Outputs (for Route53)
###############################################################################

output "dns_alias_target" {
  description = "DNS alias target configuration for Route53"
  value = {
    name                   = aws_cloudfront_distribution.main.domain_name
    zone_id                = aws_cloudfront_distribution.main.hosted_zone_id
    evaluate_target_health = false
  }
}

###############################################################################
# Summary Output
###############################################################################

output "cdn_summary" {
  description = "Summary of CloudFront CDN configuration"
  value = {
    distribution_id     = aws_cloudfront_distribution.main.id
    distribution_domain = aws_cloudfront_distribution.main.domain_name
    price_class         = var.price_class
    logging_enabled     = var.enable_logging
    waf_enabled         = var.web_acl_arn != null
    origin_shield       = var.enable_origin_shield
    aliases             = var.domain_aliases
  }
}
