# ===========================================
# CDN Module Outputs (AWS CloudFront)
# ===========================================

output "cloudfront_distribution_id" {
  description = "CloudFront distribution ID"
  value       = aws_cloudfront_distribution.main.id
}

output "cloudfront_distribution_arn" {
  description = "CloudFront distribution ARN"
  value       = aws_cloudfront_distribution.main.arn
}

output "cloudfront_domain_name" {
  description = "CloudFront distribution domain name"
  value       = aws_cloudfront_distribution.main.domain_name
}

output "cloudfront_hosted_zone_id" {
  description = "CloudFront distribution Route53 hosted zone ID"
  value       = aws_cloudfront_distribution.main.hosted_zone_id
}

output "s3_static_assets_bucket" {
  description = "S3 bucket name for static assets"
  value       = aws_s3_bucket.static_assets.id
}

output "s3_static_assets_arn" {
  description = "S3 bucket ARN for static assets"
  value       = aws_s3_bucket.static_assets.arn
}

output "s3_static_assets_domain" {
  description = "S3 bucket regional domain name"
  value       = aws_s3_bucket.static_assets.bucket_regional_domain_name
}

output "s3_logs_bucket" {
  description = "S3 bucket name for CDN logs"
  value       = aws_s3_bucket.logs.id
}
