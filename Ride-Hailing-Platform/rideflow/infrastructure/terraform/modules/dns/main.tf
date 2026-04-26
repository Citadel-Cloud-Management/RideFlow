# ===========================================
# RideFlow DNS Module (AWS Route53)
# Multi-tenant DNS with health checks and
# failover routing for ride-hailing platform
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "dns"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  # Build the full domain name
  domain_name = var.domain_name
  api_fqdn    = "api.${local.domain_name}"
  admin_fqdn  = "admin.${local.domain_name}"
}

# ===========================================
# HOSTED ZONE
# ===========================================

resource "aws_route53_zone" "main" {
  count = var.create_hosted_zone ? 1 : 0

  name    = local.domain_name
  comment = "RideFlow ${var.environment} hosted zone"

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-zone"
  })
}

locals {
  zone_id = var.create_hosted_zone ? aws_route53_zone.main[0].zone_id : var.hosted_zone_id
}

# ===========================================
# ROOT DOMAIN -> CloudFront (A + AAAA)
# ===========================================

resource "aws_route53_record" "root_a" {
  count = var.cloudfront_domain_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = local.domain_name
  type    = "A"

  alias {
    name                   = var.cloudfront_domain_name
    zone_id                = var.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "root_aaaa" {
  count = var.cloudfront_domain_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = local.domain_name
  type    = "AAAA"

  alias {
    name                   = var.cloudfront_domain_name
    zone_id                = var.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

# ===========================================
# WILDCARD -> CloudFront (tenant subdomains)
# ===========================================

resource "aws_route53_record" "wildcard_a" {
  count = var.cloudfront_domain_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = "*.${local.domain_name}"
  type    = "A"

  alias {
    name                   = var.cloudfront_domain_name
    zone_id                = var.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "wildcard_aaaa" {
  count = var.cloudfront_domain_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = "*.${local.domain_name}"
  type    = "AAAA"

  alias {
    name                   = var.cloudfront_domain_name
    zone_id                = var.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

# ===========================================
# ADMIN -> CloudFront (explicit for clarity)
# ===========================================

resource "aws_route53_record" "admin_a" {
  count = var.cloudfront_domain_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = local.admin_fqdn
  type    = "A"

  alias {
    name                   = var.cloudfront_domain_name
    zone_id                = var.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_route53_record" "admin_aaaa" {
  count = var.cloudfront_domain_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = local.admin_fqdn
  type    = "AAAA"

  alias {
    name                   = var.cloudfront_domain_name
    zone_id                = var.cloudfront_hosted_zone_id
    evaluate_target_health = false
  }
}

# ===========================================
# API -> ALB (primary, with health check)
# ===========================================

resource "aws_route53_record" "api_primary" {
  count = var.enable_failover ? 1 : 0

  zone_id = local.zone_id
  name    = local.api_fqdn
  type    = "A"

  failover_routing_policy {
    type = "PRIMARY"
  }

  set_identifier = "api-primary"

  alias {
    name                   = var.alb_dns_name
    zone_id                = var.alb_zone_id
    evaluate_target_health = true
  }

  health_check_id = aws_route53_health_check.api[0].id
}

resource "aws_route53_record" "api_secondary" {
  count = var.enable_failover && var.dr_alb_dns_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = local.api_fqdn
  type    = "A"

  failover_routing_policy {
    type = "SECONDARY"
  }

  set_identifier = "api-secondary"

  alias {
    name                   = var.dr_alb_dns_name
    zone_id                = var.dr_alb_zone_id
    evaluate_target_health = true
  }
}

# Simple record when failover is disabled
resource "aws_route53_record" "api_simple" {
  count = !var.enable_failover && var.alb_dns_name != "" ? 1 : 0

  zone_id = local.zone_id
  name    = local.api_fqdn
  type    = "A"

  alias {
    name                   = var.alb_dns_name
    zone_id                = var.alb_zone_id
    evaluate_target_health = true
  }
}

# ===========================================
# LATENCY-BASED ROUTING (multi-region future)
# ===========================================

resource "aws_route53_record" "api_latency" {
  for_each = var.enable_latency_routing ? var.regional_alb_endpoints : {}

  zone_id = local.zone_id
  name    = local.api_fqdn
  type    = "A"

  latency_routing_policy {
    region = each.key
  }

  set_identifier = "api-${each.key}"

  alias {
    name                   = each.value.dns_name
    zone_id                = each.value.zone_id
    evaluate_target_health = true
  }
}

# ===========================================
# HEALTH CHECKS
# ===========================================

resource "aws_route53_health_check" "api" {
  count = var.enable_failover ? 1 : 0

  fqdn              = local.api_fqdn
  port               = 443
  type               = "HTTPS"
  resource_path      = var.health_check_path
  failure_threshold  = var.health_check_failure_threshold
  request_interval   = var.health_check_interval
  measure_latency    = true
  enable_sni         = true

  regions = var.health_check_regions

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-api-health"
  })
}

resource "aws_cloudwatch_metric_alarm" "api_health" {
  count = var.enable_failover && var.alarm_sns_topic_arn != "" ? 1 : 0

  alarm_name          = "${var.resource_prefix}-api-health-check"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 2
  metric_name         = "HealthCheckStatus"
  namespace           = "AWS/Route53"
  period              = 60
  statistic           = "Minimum"
  threshold           = 1
  alarm_description   = "API health check failed — potential failover to DR region"
  treat_missing_data  = "breaching"

  dimensions = {
    HealthCheckId = aws_route53_health_check.api[0].id
  }

  alarm_actions = [var.alarm_sns_topic_arn]
  ok_actions    = [var.alarm_sns_topic_arn]

  tags = local.default_tags
}

# ===========================================
# ACM DNS VALIDATION RECORDS
# ===========================================

resource "aws_route53_record" "acm_validation" {
  for_each = var.acm_domain_validation_options

  zone_id = local.zone_id
  name    = each.value.resource_record_name
  type    = each.value.resource_record_type
  ttl     = 60
  records = [each.value.resource_record_value]

  allow_overwrite = true
}

# ===========================================
# ADDITIONAL CNAME RECORDS
# ===========================================

resource "aws_route53_record" "additional_cnames" {
  for_each = var.additional_cname_records

  zone_id = local.zone_id
  name    = each.key
  type    = "CNAME"
  ttl     = each.value.ttl
  records = [each.value.value]
}

# ===========================================
# MX RECORDS (email)
# ===========================================

resource "aws_route53_record" "mx" {
  count = length(var.mx_records) > 0 ? 1 : 0

  zone_id = local.zone_id
  name    = local.domain_name
  type    = "MX"
  ttl     = 3600
  records = var.mx_records
}

# ===========================================
# TXT RECORDS (SPF, DKIM, verification)
# ===========================================

resource "aws_route53_record" "txt" {
  count = length(var.txt_records) > 0 ? 1 : 0

  zone_id = local.zone_id
  name    = local.domain_name
  type    = "TXT"
  ttl     = 3600
  records = var.txt_records
}
