###############################################################################
# S3 Storage Module - Outputs
###############################################################################

# -----------------------------------------------------------------------------
# Bucket ARNs
# -----------------------------------------------------------------------------

output "bucket_arns" {
  description = "Map of bucket types to their ARNs"
  value       = { for k, v in aws_s3_bucket.this : k => v.arn }
}

# -----------------------------------------------------------------------------
# Bucket IDs (Names)
# -----------------------------------------------------------------------------

output "bucket_ids" {
  description = "Map of bucket types to their IDs (bucket names)"
  value       = { for k, v in aws_s3_bucket.this : k => v.id }
}

# -----------------------------------------------------------------------------
# Bucket Regional Domain Names
# -----------------------------------------------------------------------------

output "bucket_domains" {
  description = "Map of bucket types to their regional domain names"
  value       = { for k, v in aws_s3_bucket.this : k => v.bucket_regional_domain_name }
}

# -----------------------------------------------------------------------------
# Additional Useful Outputs
# -----------------------------------------------------------------------------

output "bucket_hosted_zone_ids" {
  description = "Map of bucket types to their hosted zone IDs (for Route53 alias records)"
  value       = { for k, v in aws_s3_bucket.this : k => v.hosted_zone_id }
}

output "bucket_regions" {
  description = "Map of bucket types to their AWS regions"
  value       = { for k, v in aws_s3_bucket.this : k => v.region }
}

output "content_bucket_arn" {
  description = "ARN of the content bucket (convenience output)"
  value       = try(aws_s3_bucket.this["content"].arn, null)
}

output "content_bucket_id" {
  description = "ID of the content bucket (convenience output)"
  value       = try(aws_s3_bucket.this["content"].id, null)
}

output "assets_bucket_arn" {
  description = "ARN of the assets bucket (convenience output)"
  value       = try(aws_s3_bucket.this["assets"].arn, null)
}

output "assets_bucket_id" {
  description = "ID of the assets bucket (convenience output)"
  value       = try(aws_s3_bucket.this["assets"].id, null)
}

output "assets_bucket_domain" {
  description = "Regional domain name of the assets bucket (convenience output)"
  value       = try(aws_s3_bucket.this["assets"].bucket_regional_domain_name, null)
}

output "analytics_bucket_arn" {
  description = "ARN of the analytics bucket (convenience output)"
  value       = try(aws_s3_bucket.this["analytics"].arn, null)
}

output "analytics_bucket_id" {
  description = "ID of the analytics bucket (convenience output)"
  value       = try(aws_s3_bucket.this["analytics"].id, null)
}

output "backups_bucket_arn" {
  description = "ARN of the backups bucket (convenience output)"
  value       = try(aws_s3_bucket.this["backups"].arn, null)
}

output "backups_bucket_id" {
  description = "ID of the backups bucket (convenience output)"
  value       = try(aws_s3_bucket.this["backups"].id, null)
}

output "logs_bucket_arn" {
  description = "ARN of the logs bucket (convenience output)"
  value       = try(aws_s3_bucket.this["logs"].arn, null)
}

output "logs_bucket_id" {
  description = "ID of the logs bucket (convenience output)"
  value       = try(aws_s3_bucket.this["logs"].id, null)
}

# -----------------------------------------------------------------------------
# S3 Website Endpoints (if website hosting is enabled)
# -----------------------------------------------------------------------------

output "bucket_website_endpoints" {
  description = "Map of bucket types to their website endpoints (if website hosting is configured)"
  value       = { for k, v in aws_s3_bucket.this : k => v.website_endpoint }
}

# -----------------------------------------------------------------------------
# Full Bucket Details (for advanced use cases)
# -----------------------------------------------------------------------------

output "buckets" {
  description = "Full map of bucket configurations including all attributes"
  value = {
    for k, v in aws_s3_bucket.this : k => {
      arn                         = v.arn
      id                          = v.id
      bucket                      = v.bucket
      bucket_domain_name          = v.bucket_domain_name
      bucket_regional_domain_name = v.bucket_regional_domain_name
      hosted_zone_id              = v.hosted_zone_id
      region                      = v.region
    }
  }
}

# -----------------------------------------------------------------------------
# KMS Key Information
# -----------------------------------------------------------------------------

output "kms_key_arn" {
  description = "ARN of the KMS key used for bucket encryption"
  value       = var.kms_key_arn
}

# -----------------------------------------------------------------------------
# Access Logging Configuration
# -----------------------------------------------------------------------------

output "access_logging_bucket" {
  description = "ID of the bucket used for access logging"
  value       = try(aws_s3_bucket.this["logs"].id, null)
}

output "access_logging_prefix" {
  description = "Prefix used for access logs"
  value       = "s3-access-logs/"
}
