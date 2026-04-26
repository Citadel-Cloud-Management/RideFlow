# ===========================================
# RideFlow Certificates Module Outputs
# ===========================================

# ===========================================
# CLOUDFRONT CERTIFICATE (us-east-1)
# ===========================================

output "cloudfront_certificate_arn" {
  description = "ARN of the ACM certificate for CloudFront (us-east-1)"
  value       = aws_acm_certificate.cloudfront.arn
}

output "cloudfront_certificate_domain" {
  description = "Domain name of the CloudFront certificate"
  value       = aws_acm_certificate.cloudfront.domain_name
}

output "cloudfront_certificate_status" {
  description = "Status of the CloudFront certificate"
  value       = aws_acm_certificate.cloudfront.status
}

output "cloudfront_certificate_validated_arn" {
  description = "ARN of the validated CloudFront certificate. Use this for CloudFront distribution config."
  value       = try(aws_acm_certificate_validation.cloudfront[0].certificate_arn, aws_acm_certificate.cloudfront.arn)
}

# ===========================================
# ALB CERTIFICATE (regional)
# ===========================================

output "alb_certificate_arn" {
  description = "ARN of the ACM certificate for the ALB"
  value       = try(aws_acm_certificate.alb[0].arn, "")
}

output "alb_certificate_domain" {
  description = "Domain name of the ALB certificate"
  value       = try(aws_acm_certificate.alb[0].domain_name, "")
}

output "alb_certificate_validated_arn" {
  description = "ARN of the validated ALB certificate. Use this for ALB listener config."
  value       = try(aws_acm_certificate_validation.alb[0].certificate_arn, try(aws_acm_certificate.alb[0].arn, ""))
}

# ===========================================
# DNS VALIDATION OPTIONS
# (use when route53_zone_id is not provided)
# ===========================================

output "cloudfront_domain_validation_options" {
  description = "CloudFront certificate DNS validation options for external DNS management"
  value = {
    for dvo in aws_acm_certificate.cloudfront.domain_validation_options : dvo.domain_name => {
      resource_record_name  = dvo.resource_record_name
      resource_record_type  = dvo.resource_record_type
      resource_record_value = dvo.resource_record_value
    }
  }
}

output "alb_domain_validation_options" {
  description = "ALB certificate DNS validation options for external DNS management"
  value = var.create_alb_certificate ? {
    for dvo in aws_acm_certificate.alb[0].domain_validation_options : dvo.domain_name => {
      resource_record_name  = dvo.resource_record_name
      resource_record_type  = dvo.resource_record_type
      resource_record_value = dvo.resource_record_value
    }
  } : {}
}
