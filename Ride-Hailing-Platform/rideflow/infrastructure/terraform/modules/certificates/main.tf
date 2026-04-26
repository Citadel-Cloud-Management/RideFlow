# ===========================================
# RideFlow Certificates Module (AWS ACM)
# TLS certificates for CloudFront and ALB
# with DNS validation via Route53
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "certificates"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  # Subject alternative names: wildcard + any extra SANs
  cloudfront_sans = distinct(concat(
    ["*.${var.domain_name}"],
    var.additional_sans
  ))

  alb_sans = distinct(concat(
    var.alb_additional_sans
  ))
}

# ===========================================
# CLOUDFRONT CERTIFICATE (must be us-east-1)
# ===========================================
# CloudFront requires certificates in us-east-1.
# This resource uses the aws.us_east_1 provider alias.

resource "aws_acm_certificate" "cloudfront" {
  provider = aws.us_east_1

  domain_name               = var.domain_name
  subject_alternative_names = local.cloudfront_sans
  validation_method         = "DNS"

  options {
    certificate_transparency_logging_preference = var.enable_ct_logging ? "ENABLED" : "DISABLED"
  }

  lifecycle {
    create_before_destroy = true
  }

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-cloudfront-cert"
    Purpose = "cloudfront"
  })
}

# ===========================================
# ALB CERTIFICATE (regional)
# ===========================================

resource "aws_acm_certificate" "alb" {
  count = var.create_alb_certificate ? 1 : 0

  domain_name               = "api.${var.domain_name}"
  subject_alternative_names = local.alb_sans
  validation_method         = "DNS"

  options {
    certificate_transparency_logging_preference = var.enable_ct_logging ? "ENABLED" : "DISABLED"
  }

  lifecycle {
    create_before_destroy = true
  }

  tags = merge(local.default_tags, {
    Name    = "${var.resource_prefix}-alb-cert"
    Purpose = "alb"
  })
}

# ===========================================
# DNS VALIDATION RECORDS
# ===========================================
# These outputs feed into the DNS module's
# acm_domain_validation_options variable.
# When a Route53 zone_id is provided, we
# create the validation records directly.

resource "aws_route53_record" "cloudfront_validation" {
  for_each = var.route53_zone_id != "" ? {
    for dvo in aws_acm_certificate.cloudfront.domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  } : {}

  zone_id         = var.route53_zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
  allow_overwrite = true
}

resource "aws_route53_record" "alb_validation" {
  for_each = var.route53_zone_id != "" && var.create_alb_certificate ? {
    for dvo in aws_acm_certificate.alb[0].domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  } : {}

  zone_id         = var.route53_zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
  allow_overwrite = true
}

# ===========================================
# CERTIFICATE VALIDATION WAITER
# ===========================================
# Blocks until ACM confirms the certificate
# is issued. Requires DNS records to exist.

resource "aws_acm_certificate_validation" "cloudfront" {
  count = var.route53_zone_id != "" ? 1 : 0

  provider = aws.us_east_1

  certificate_arn         = aws_acm_certificate.cloudfront.arn
  validation_record_fqdns = [for r in aws_route53_record.cloudfront_validation : r.fqdn]

  timeouts {
    create = var.validation_timeout
  }
}

resource "aws_acm_certificate_validation" "alb" {
  count = var.route53_zone_id != "" && var.create_alb_certificate ? 1 : 0

  certificate_arn         = aws_acm_certificate.alb[0].arn
  validation_record_fqdns = [for r in aws_route53_record.alb_validation : r.fqdn]

  timeouts {
    create = var.validation_timeout
  }
}
