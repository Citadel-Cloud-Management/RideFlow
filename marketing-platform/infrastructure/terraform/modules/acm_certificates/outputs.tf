# ===============================================================================
# ACM CERTIFICATES MODULE - Outputs
# ===============================================================================

# -------------------------------------------------------------------------------
# PRIMARY CERTIFICATE
# -------------------------------------------------------------------------------

output "certificate_arn" {
  description = "ARN of the primary certificate"
  value       = var.create_certificate ? aws_acm_certificate.main[0].arn : null
}

output "certificate_id" {
  description = "ID of the primary certificate"
  value       = var.create_certificate ? aws_acm_certificate.main[0].id : null
}

output "certificate_domain_name" {
  description = "Domain name of the primary certificate"
  value       = var.create_certificate ? aws_acm_certificate.main[0].domain_name : null
}

output "certificate_status" {
  description = "Status of the primary certificate"
  value       = var.create_certificate ? aws_acm_certificate.main[0].status : null
}

output "certificate_not_after" {
  description = "Expiration date of the primary certificate"
  value       = var.create_certificate ? aws_acm_certificate.main[0].not_after : null
}

output "certificate_not_before" {
  description = "Start date of the primary certificate"
  value       = var.create_certificate ? aws_acm_certificate.main[0].not_before : null
}

# -------------------------------------------------------------------------------
# CERTIFICATE VALIDATION
# -------------------------------------------------------------------------------

output "certificate_validated" {
  description = "Whether the primary certificate is validated"
  value       = var.create_certificate && var.wait_for_validation ? aws_acm_certificate_validation.main[0].id != null : false
}

output "validation_record_fqdns" {
  description = "FQDNs of validation records created"
  value = var.create_certificate && var.create_route53_records ? [
    for record in aws_route53_record.validation : record.fqdn
  ] : []
}

output "domain_validation_options" {
  description = "Domain validation options for manual DNS setup"
  value = var.create_certificate ? [
    for dvo in aws_acm_certificate.main[0].domain_validation_options : {
      domain_name           = dvo.domain_name
      resource_record_name  = dvo.resource_record_name
      resource_record_type  = dvo.resource_record_type
      resource_record_value = dvo.resource_record_value
    }
  ] : []
}

# -------------------------------------------------------------------------------
# CLOUDFRONT CERTIFICATE (us-east-1)
# -------------------------------------------------------------------------------

output "cloudfront_certificate_arn" {
  description = "ARN of the CloudFront certificate (us-east-1)"
  value       = var.create_cloudfront_certificate ? aws_acm_certificate.cloudfront[0].arn : null
}

output "cloudfront_certificate_id" {
  description = "ID of the CloudFront certificate"
  value       = var.create_cloudfront_certificate ? aws_acm_certificate.cloudfront[0].id : null
}

output "cloudfront_certificate_domain_name" {
  description = "Domain name of the CloudFront certificate"
  value       = var.create_cloudfront_certificate ? aws_acm_certificate.cloudfront[0].domain_name : null
}

output "cloudfront_certificate_status" {
  description = "Status of the CloudFront certificate"
  value       = var.create_cloudfront_certificate ? aws_acm_certificate.cloudfront[0].status : null
}

output "cloudfront_certificate_validated" {
  description = "Whether the CloudFront certificate is validated"
  value       = var.create_cloudfront_certificate && var.wait_for_validation ? aws_acm_certificate_validation.cloudfront[0].id != null : false
}

output "cloudfront_domain_validation_options" {
  description = "Domain validation options for CloudFront certificate"
  value = var.create_cloudfront_certificate ? [
    for dvo in aws_acm_certificate.cloudfront[0].domain_validation_options : {
      domain_name           = dvo.domain_name
      resource_record_name  = dvo.resource_record_name
      resource_record_type  = dvo.resource_record_type
      resource_record_value = dvo.resource_record_value
    }
  ] : []
}

# -------------------------------------------------------------------------------
# ADDITIONAL CERTIFICATES
# -------------------------------------------------------------------------------

output "additional_certificate_arns" {
  description = "ARNs of additional certificates"
  value = {
    for k, v in aws_acm_certificate.additional : k => v.arn
  }
}

output "additional_certificate_ids" {
  description = "IDs of additional certificates"
  value = {
    for k, v in aws_acm_certificate.additional : k => v.id
  }
}

output "additional_certificate_statuses" {
  description = "Statuses of additional certificates"
  value = {
    for k, v in aws_acm_certificate.additional : k => v.status
  }
}

output "additional_certificate_domain_validation_options" {
  description = "Domain validation options for additional certificates"
  value = {
    for k, v in aws_acm_certificate.additional : k => [
      for dvo in v.domain_validation_options : {
        domain_name           = dvo.domain_name
        resource_record_name  = dvo.resource_record_name
        resource_record_type  = dvo.resource_record_type
        resource_record_value = dvo.resource_record_value
      }
    ]
  }
}

# -------------------------------------------------------------------------------
# IMPORTED CERTIFICATES
# -------------------------------------------------------------------------------

output "imported_certificate_arns" {
  description = "ARNs of imported certificates"
  value = {
    for k, v in aws_acm_certificate.imported : k => v.arn
  }
}

output "imported_certificate_ids" {
  description = "IDs of imported certificates"
  value = {
    for k, v in aws_acm_certificate.imported : k => v.id
  }
}

# -------------------------------------------------------------------------------
# ALL CERTIFICATES SUMMARY
# -------------------------------------------------------------------------------

output "all_certificate_arns" {
  description = "Map of all certificate ARNs"
  value = merge(
    var.create_certificate ? { "primary" = aws_acm_certificate.main[0].arn } : {},
    var.create_cloudfront_certificate ? { "cloudfront" = aws_acm_certificate.cloudfront[0].arn } : {},
    { for k, v in aws_acm_certificate.additional : k => v.arn },
    { for k, v in aws_acm_certificate.imported : "${k}-imported" => v.arn }
  )
}

output "certificate_count" {
  description = "Total number of certificates created"
  value = (
    (var.create_certificate ? 1 : 0) +
    (var.create_cloudfront_certificate ? 1 : 0) +
    length(aws_acm_certificate.additional) +
    length(aws_acm_certificate.imported)
  )
}

# -------------------------------------------------------------------------------
# RENEWAL INFORMATION
# -------------------------------------------------------------------------------

output "certificates_expiring_soon" {
  description = "List of certificates expiring within 30 days"
  value = compact(concat(
    var.create_certificate && aws_acm_certificate.main[0].not_after != null ? [
      timecmp(aws_acm_certificate.main[0].not_after, timeadd(timestamp(), "720h")) < 0 ? aws_acm_certificate.main[0].arn : ""
    ] : [],
    var.create_cloudfront_certificate && aws_acm_certificate.cloudfront[0].not_after != null ? [
      timecmp(aws_acm_certificate.cloudfront[0].not_after, timeadd(timestamp(), "720h")) < 0 ? aws_acm_certificate.cloudfront[0].arn : ""
    ] : []
  ))
}
