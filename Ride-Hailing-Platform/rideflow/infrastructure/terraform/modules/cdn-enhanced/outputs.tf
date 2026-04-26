# ===========================================
# RideFlow Enhanced CDN Module Outputs
# ===========================================

# ===========================================
# FRONTEND DISTRIBUTION
# ===========================================

output "frontend_distribution_id" {
  description = "Frontend CloudFront distribution ID"
  value       = aws_cloudfront_distribution.frontend.id
}

output "frontend_distribution_arn" {
  description = "Frontend CloudFront distribution ARN"
  value       = aws_cloudfront_distribution.frontend.arn
}

output "frontend_domain_name" {
  description = "Frontend CloudFront distribution domain name"
  value       = aws_cloudfront_distribution.frontend.domain_name
}

output "frontend_hosted_zone_id" {
  description = "Frontend CloudFront distribution hosted zone ID (for Route53 alias)"
  value       = aws_cloudfront_distribution.frontend.hosted_zone_id
}

# ===========================================
# API DISTRIBUTION
# ===========================================

output "api_distribution_id" {
  description = "API CloudFront distribution ID"
  value       = try(aws_cloudfront_distribution.api[0].id, "")
}

output "api_distribution_arn" {
  description = "API CloudFront distribution ARN"
  value       = try(aws_cloudfront_distribution.api[0].arn, "")
}

output "api_domain_name" {
  description = "API CloudFront distribution domain name"
  value       = try(aws_cloudfront_distribution.api[0].domain_name, "")
}

output "api_hosted_zone_id" {
  description = "API CloudFront distribution hosted zone ID (for Route53 alias)"
  value       = try(aws_cloudfront_distribution.api[0].hosted_zone_id, "")
}

# ===========================================
# S3 BUCKETS
# ===========================================

output "frontend_bucket_id" {
  description = "S3 bucket ID for frontend static assets"
  value       = aws_s3_bucket.frontend.id
}

output "frontend_bucket_arn" {
  description = "S3 bucket ARN for frontend static assets"
  value       = aws_s3_bucket.frontend.arn
}

output "frontend_bucket_domain_name" {
  description = "S3 bucket regional domain name for frontend"
  value       = aws_s3_bucket.frontend.bucket_regional_domain_name
}

output "logs_bucket_id" {
  description = "S3 bucket ID for CloudFront access logs"
  value       = try(aws_s3_bucket.logs[0].id, "")
}

# ===========================================
# CACHE AND HEADERS POLICIES
# ===========================================

output "static_assets_cache_policy_id" {
  description = "CloudFront cache policy ID for static assets"
  value       = aws_cloudfront_cache_policy.static_assets.id
}

output "security_headers_policy_id" {
  description = "CloudFront response headers policy ID with security headers"
  value       = aws_cloudfront_response_headers_policy.security.id
}

# ===========================================
# MONITORING
# ===========================================

output "frontend_5xx_alarm_arn" {
  description = "CloudWatch alarm ARN for frontend 5xx errors"
  value       = try(aws_cloudwatch_metric_alarm.frontend_5xx[0].arn, "")
}

output "api_5xx_alarm_arn" {
  description = "CloudWatch alarm ARN for API 5xx errors"
  value       = try(aws_cloudwatch_metric_alarm.api_5xx[0].arn, "")
}
