# ===============================================================================
# ACM CERTIFICATES MODULE - AWS Certificate Manager
# Marketing SaaS Platform - AWS Native Only
# ===============================================================================

# -------------------------------------------------------------------------------
# DATA SOURCES
# -------------------------------------------------------------------------------

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  default_tags = {
    Module    = "acm_certificates"
    Service   = "certificates"
    ManagedBy = "terraform"
  }

  tags = merge(local.default_tags, var.tags)

  # Combine domain name with SANs for DNS validation
  all_domains = concat([var.domain_name], var.subject_alternative_names)

  # Build domain validation options map
  domain_validation_options = var.create_certificate ? {
    for dvo in aws_acm_certificate.main[0].domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  } : {}
}

# -------------------------------------------------------------------------------
# ACM CERTIFICATE (Regional - Default Provider)
# -------------------------------------------------------------------------------

resource "aws_acm_certificate" "main" {
  count = var.create_certificate ? 1 : 0

  domain_name               = var.domain_name
  subject_alternative_names = var.subject_alternative_names
  validation_method         = var.validation_method

  key_algorithm = var.key_algorithm

  dynamic "options" {
    for_each = var.certificate_transparency_logging_preference != null ? [1] : []
    content {
      certificate_transparency_logging_preference = var.certificate_transparency_logging_preference
    }
  }

  tags = merge(local.tags, {
    Name   = "${var.name_prefix}-cert"
    Domain = var.domain_name
  })

  lifecycle {
    create_before_destroy = true
  }
}

# -------------------------------------------------------------------------------
# DNS VALIDATION RECORDS (Route53)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "validation" {
  for_each = var.create_certificate && var.validation_method == "DNS" && var.create_route53_records ? {
    for dvo in aws_acm_certificate.main[0].domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  } : {}

  allow_overwrite = true
  zone_id         = var.route53_zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
}

# -------------------------------------------------------------------------------
# CERTIFICATE VALIDATION
# -------------------------------------------------------------------------------

resource "aws_acm_certificate_validation" "main" {
  count = var.create_certificate && var.validation_method == "DNS" && var.wait_for_validation ? 1 : 0

  certificate_arn         = aws_acm_certificate.main[0].arn
  validation_record_fqdns = var.create_route53_records ? [for record in aws_route53_record.validation : record.fqdn] : var.validation_record_fqdns

  timeouts {
    create = var.validation_timeout
  }
}

# -------------------------------------------------------------------------------
# ACM CERTIFICATE FOR CLOUDFRONT (us-east-1)
# This uses a separate provider alias for us-east-1
# -------------------------------------------------------------------------------

resource "aws_acm_certificate" "cloudfront" {
  count    = var.create_cloudfront_certificate ? 1 : 0
  provider = aws.us_east_1

  domain_name               = var.cloudfront_domain_name != null ? var.cloudfront_domain_name : var.domain_name
  subject_alternative_names = var.cloudfront_subject_alternative_names != null ? var.cloudfront_subject_alternative_names : var.subject_alternative_names
  validation_method         = var.validation_method

  key_algorithm = var.key_algorithm

  dynamic "options" {
    for_each = var.certificate_transparency_logging_preference != null ? [1] : []
    content {
      certificate_transparency_logging_preference = var.certificate_transparency_logging_preference
    }
  }

  tags = merge(local.tags, {
    Name   = "${var.name_prefix}-cloudfront-cert"
    Domain = var.cloudfront_domain_name != null ? var.cloudfront_domain_name : var.domain_name
    Region = "us-east-1"
  })

  lifecycle {
    create_before_destroy = true
  }
}

# DNS Validation Records for CloudFront Certificate
resource "aws_route53_record" "cloudfront_validation" {
  for_each = var.create_cloudfront_certificate && var.validation_method == "DNS" && var.create_route53_records ? {
    for dvo in aws_acm_certificate.cloudfront[0].domain_validation_options : dvo.domain_name => {
      name   = dvo.resource_record_name
      type   = dvo.resource_record_type
      record = dvo.resource_record_value
    }
  } : {}

  allow_overwrite = true
  zone_id         = var.route53_zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
}

# CloudFront Certificate Validation
resource "aws_acm_certificate_validation" "cloudfront" {
  count    = var.create_cloudfront_certificate && var.validation_method == "DNS" && var.wait_for_validation ? 1 : 0
  provider = aws.us_east_1

  certificate_arn         = aws_acm_certificate.cloudfront[0].arn
  validation_record_fqdns = var.create_route53_records ? [for record in aws_route53_record.cloudfront_validation : record.fqdn] : var.cloudfront_validation_record_fqdns

  timeouts {
    create = var.validation_timeout
  }
}

# -------------------------------------------------------------------------------
# ADDITIONAL REGIONAL CERTIFICATES
# -------------------------------------------------------------------------------

resource "aws_acm_certificate" "additional" {
  for_each = var.additional_certificates

  domain_name               = each.value.domain_name
  subject_alternative_names = lookup(each.value, "subject_alternative_names", [])
  validation_method         = lookup(each.value, "validation_method", "DNS")

  key_algorithm = lookup(each.value, "key_algorithm", var.key_algorithm)

  dynamic "options" {
    for_each = lookup(each.value, "certificate_transparency_logging_preference", null) != null ? [1] : []
    content {
      certificate_transparency_logging_preference = each.value.certificate_transparency_logging_preference
    }
  }

  tags = merge(local.tags, {
    Name   = "${var.name_prefix}-${each.key}-cert"
    Domain = each.value.domain_name
  })

  lifecycle {
    create_before_destroy = true
  }
}

# DNS Validation for Additional Certificates
resource "aws_route53_record" "additional_validation" {
  for_each = var.create_route53_records ? merge([
    for cert_key, cert in aws_acm_certificate.additional : {
      for dvo in cert.domain_validation_options :
      "${cert_key}-${dvo.domain_name}" => {
        cert_key = cert_key
        name     = dvo.resource_record_name
        type     = dvo.resource_record_type
        record   = dvo.resource_record_value
        zone_id  = lookup(var.additional_certificates[cert_key], "route53_zone_id", var.route53_zone_id)
      }
    }
  ]...) : {}

  allow_overwrite = true
  zone_id         = each.value.zone_id
  name            = each.value.name
  type            = each.value.type
  ttl             = 60
  records         = [each.value.record]
}

resource "aws_acm_certificate_validation" "additional" {
  for_each = var.wait_for_validation ? {
    for k, v in aws_acm_certificate.additional : k => v
    if lookup(var.additional_certificates[k], "validation_method", "DNS") == "DNS"
  } : {}

  certificate_arn = each.value.arn
  validation_record_fqdns = [
    for record_key, record in aws_route53_record.additional_validation :
    record.fqdn if startswith(record_key, "${each.key}-")
  ]

  timeouts {
    create = var.validation_timeout
  }
}

# -------------------------------------------------------------------------------
# IMPORTED CERTIFICATES
# -------------------------------------------------------------------------------

resource "aws_acm_certificate" "imported" {
  for_each = var.imported_certificates

  private_key       = each.value.private_key
  certificate_body  = each.value.certificate_body
  certificate_chain = lookup(each.value, "certificate_chain", null)

  tags = merge(local.tags, {
    Name     = "${var.name_prefix}-${each.key}-imported-cert"
    Imported = "true"
  })

  lifecycle {
    create_before_destroy = true
  }
}
