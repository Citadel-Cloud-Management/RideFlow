# ===============================================================================
# ROUTE53 DNS MODULE - Amazon Route53
# Marketing SaaS Platform - AWS Native Only
# ===============================================================================

# -------------------------------------------------------------------------------
# DATA SOURCES
# -------------------------------------------------------------------------------

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  default_tags = {
    Module    = "route53_dns"
    Service   = "dns"
    ManagedBy = "terraform"
  }

  tags = merge(local.default_tags, var.tags)

  # Use existing zone or create new one
  zone_id = var.create_hosted_zone ? aws_route53_zone.main[0].zone_id : var.existing_zone_id
}

# -------------------------------------------------------------------------------
# HOSTED ZONE (Optional - Create New)
# -------------------------------------------------------------------------------

resource "aws_route53_zone" "main" {
  count = var.create_hosted_zone ? 1 : 0

  name          = var.domain_name
  comment       = var.zone_comment
  force_destroy = var.force_destroy

  dynamic "vpc" {
    for_each = var.private_zone ? [1] : []
    content {
      vpc_id     = var.vpc_id
      vpc_region = var.vpc_region
    }
  }

  tags = merge(local.tags, {
    Name = var.domain_name
  })
}

# -------------------------------------------------------------------------------
# CLOUDFRONT DISTRIBUTION RECORDS (A/AAAA)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "cloudfront_a" {
  for_each = var.cloudfront_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "A"

  alias {
    name                   = each.value.cloudfront_domain_name
    zone_id                = each.value.cloudfront_zone_id
    evaluate_target_health = lookup(each.value, "evaluate_target_health", false)
  }
}

resource "aws_route53_record" "cloudfront_aaaa" {
  for_each = var.cloudfront_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "AAAA"

  alias {
    name                   = each.value.cloudfront_domain_name
    zone_id                = each.value.cloudfront_zone_id
    evaluate_target_health = lookup(each.value, "evaluate_target_health", false)
  }
}

# -------------------------------------------------------------------------------
# API GATEWAY RECORDS (CNAME/A with Alias)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "api_gateway" {
  for_each = var.api_gateway_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "A"

  alias {
    name                   = each.value.api_gateway_domain_name
    zone_id                = each.value.api_gateway_zone_id
    evaluate_target_health = lookup(each.value, "evaluate_target_health", true)
  }
}

# -------------------------------------------------------------------------------
# ALB/ELB RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "alb" {
  for_each = var.alb_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "A"

  alias {
    name                   = each.value.alb_dns_name
    zone_id                = each.value.alb_zone_id
    evaluate_target_health = lookup(each.value, "evaluate_target_health", true)
  }
}

# -------------------------------------------------------------------------------
# CNAME RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "cname" {
  for_each = var.cname_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "CNAME"
  ttl     = lookup(each.value, "ttl", 300)
  records = [each.value.value]
}

# -------------------------------------------------------------------------------
# A RECORDS (Non-Alias)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "a" {
  for_each = var.a_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "A"
  ttl     = lookup(each.value, "ttl", 300)
  records = each.value.values
}

# -------------------------------------------------------------------------------
# AAAA RECORDS (Non-Alias)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "aaaa" {
  for_each = var.aaaa_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "AAAA"
  ttl     = lookup(each.value, "ttl", 300)
  records = each.value.values
}

# -------------------------------------------------------------------------------
# TXT RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "txt" {
  for_each = var.txt_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "TXT"
  ttl     = lookup(each.value, "ttl", 300)
  records = each.value.values
}

# -------------------------------------------------------------------------------
# MX RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "mx" {
  for_each = var.mx_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "MX"
  ttl     = lookup(each.value, "ttl", 300)
  records = each.value.values
}

# -------------------------------------------------------------------------------
# NS RECORDS (for delegation)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "ns" {
  for_each = var.ns_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "NS"
  ttl     = lookup(each.value, "ttl", 172800)
  records = each.value.values
}

# -------------------------------------------------------------------------------
# CAA RECORDS (Certificate Authority Authorization)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "caa" {
  for_each = var.caa_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = "CAA"
  ttl     = lookup(each.value, "ttl", 300)
  records = each.value.values
}

# -------------------------------------------------------------------------------
# HEALTH CHECKS
# -------------------------------------------------------------------------------

resource "aws_route53_health_check" "http" {
  for_each = { for k, v in var.health_checks : k => v if v.type == "HTTP" || v.type == "HTTPS" }

  fqdn              = each.value.fqdn
  port              = lookup(each.value, "port", each.value.type == "HTTPS" ? 443 : 80)
  type              = each.value.type
  resource_path     = lookup(each.value, "resource_path", "/")
  failure_threshold = lookup(each.value, "failure_threshold", 3)
  request_interval  = lookup(each.value, "request_interval", 30)

  enable_sni = each.value.type == "HTTPS" ? lookup(each.value, "enable_sni", true) : null

  regions = lookup(each.value, "regions", null)

  tags = merge(local.tags, {
    Name = "${var.name_prefix}-${each.key}-health-check"
  })
}

resource "aws_route53_health_check" "tcp" {
  for_each = { for k, v in var.health_checks : k => v if v.type == "TCP" }

  ip_address        = lookup(each.value, "ip_address", null)
  fqdn              = lookup(each.value, "fqdn", null)
  port              = each.value.port
  type              = "TCP"
  failure_threshold = lookup(each.value, "failure_threshold", 3)
  request_interval  = lookup(each.value, "request_interval", 30)

  regions = lookup(each.value, "regions", null)

  tags = merge(local.tags, {
    Name = "${var.name_prefix}-${each.key}-health-check"
  })
}

resource "aws_route53_health_check" "calculated" {
  for_each = { for k, v in var.health_checks : k => v if v.type == "CALCULATED" }

  type                   = "CALCULATED"
  child_health_threshold = each.value.child_health_threshold
  child_healthchecks     = each.value.child_healthchecks

  tags = merge(local.tags, {
    Name = "${var.name_prefix}-${each.key}-health-check"
  })
}

resource "aws_route53_health_check" "cloudwatch" {
  for_each = { for k, v in var.health_checks : k => v if v.type == "CLOUDWATCH_METRIC" }

  type                            = "CLOUDWATCH_METRIC"
  cloudwatch_alarm_name           = each.value.cloudwatch_alarm_name
  cloudwatch_alarm_region         = lookup(each.value, "cloudwatch_alarm_region", data.aws_region.current.name)
  insufficient_data_health_status = lookup(each.value, "insufficient_data_health_status", "LastKnownStatus")

  tags = merge(local.tags, {
    Name = "${var.name_prefix}-${each.key}-health-check"
  })
}

# -------------------------------------------------------------------------------
# HEALTH CHECK CLOUDWATCH ALARMS
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "health_check" {
  for_each = var.create_health_check_alarms ? merge(
    aws_route53_health_check.http,
    aws_route53_health_check.tcp
  ) : {}

  alarm_name          = "${var.name_prefix}-${each.key}-health-check-alarm"
  comparison_operator = "LessThanThreshold"
  evaluation_periods  = 1
  metric_name         = "HealthCheckStatus"
  namespace           = "AWS/Route53"
  period              = 60
  statistic           = "Minimum"
  threshold           = 1
  alarm_description   = "Route53 health check failed for ${each.key}"
  alarm_actions       = var.alarm_actions
  ok_actions          = var.ok_actions

  dimensions = {
    HealthCheckId = each.value.id
  }

  tags = local.tags
}

# -------------------------------------------------------------------------------
# FAILOVER RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "failover_primary" {
  for_each = var.failover_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = each.value.type

  failover_routing_policy {
    type = "PRIMARY"
  }

  set_identifier  = "${each.key}-primary"
  health_check_id = each.value.primary_health_check_id

  dynamic "alias" {
    for_each = lookup(each.value, "primary_alias", null) != null ? [each.value.primary_alias] : []
    content {
      name                   = alias.value.name
      zone_id                = alias.value.zone_id
      evaluate_target_health = lookup(alias.value, "evaluate_target_health", true)
    }
  }

  ttl     = lookup(each.value, "primary_alias", null) == null ? lookup(each.value, "ttl", 60) : null
  records = lookup(each.value, "primary_alias", null) == null ? each.value.primary_records : null
}

resource "aws_route53_record" "failover_secondary" {
  for_each = var.failover_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = each.value.type

  failover_routing_policy {
    type = "SECONDARY"
  }

  set_identifier  = "${each.key}-secondary"
  health_check_id = lookup(each.value, "secondary_health_check_id", null)

  dynamic "alias" {
    for_each = lookup(each.value, "secondary_alias", null) != null ? [each.value.secondary_alias] : []
    content {
      name                   = alias.value.name
      zone_id                = alias.value.zone_id
      evaluate_target_health = lookup(alias.value, "evaluate_target_health", true)
    }
  }

  ttl     = lookup(each.value, "secondary_alias", null) == null ? lookup(each.value, "ttl", 60) : null
  records = lookup(each.value, "secondary_alias", null) == null ? each.value.secondary_records : null
}

# -------------------------------------------------------------------------------
# WEIGHTED RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "weighted" {
  for_each = var.weighted_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = each.value.type

  weighted_routing_policy {
    weight = each.value.weight
  }

  set_identifier  = each.key
  health_check_id = lookup(each.value, "health_check_id", null)

  dynamic "alias" {
    for_each = lookup(each.value, "alias", null) != null ? [each.value.alias] : []
    content {
      name                   = alias.value.name
      zone_id                = alias.value.zone_id
      evaluate_target_health = lookup(alias.value, "evaluate_target_health", true)
    }
  }

  ttl     = lookup(each.value, "alias", null) == null ? lookup(each.value, "ttl", 300) : null
  records = lookup(each.value, "alias", null) == null ? each.value.records : null
}

# -------------------------------------------------------------------------------
# LATENCY BASED RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "latency" {
  for_each = var.latency_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = each.value.type

  latency_routing_policy {
    region = each.value.region
  }

  set_identifier  = each.key
  health_check_id = lookup(each.value, "health_check_id", null)

  dynamic "alias" {
    for_each = lookup(each.value, "alias", null) != null ? [each.value.alias] : []
    content {
      name                   = alias.value.name
      zone_id                = alias.value.zone_id
      evaluate_target_health = lookup(alias.value, "evaluate_target_health", true)
    }
  }

  ttl     = lookup(each.value, "alias", null) == null ? lookup(each.value, "ttl", 300) : null
  records = lookup(each.value, "alias", null) == null ? each.value.records : null
}

# -------------------------------------------------------------------------------
# GEOLOCATION RECORDS
# -------------------------------------------------------------------------------

resource "aws_route53_record" "geolocation" {
  for_each = var.geolocation_records

  zone_id = local.zone_id
  name    = each.value.name
  type    = each.value.type

  geolocation_routing_policy {
    continent   = lookup(each.value, "continent", null)
    country     = lookup(each.value, "country", null)
    subdivision = lookup(each.value, "subdivision", null)
  }

  set_identifier  = each.key
  health_check_id = lookup(each.value, "health_check_id", null)

  dynamic "alias" {
    for_each = lookup(each.value, "alias", null) != null ? [each.value.alias] : []
    content {
      name                   = alias.value.name
      zone_id                = alias.value.zone_id
      evaluate_target_health = lookup(alias.value, "evaluate_target_health", true)
    }
  }

  ttl     = lookup(each.value, "alias", null) == null ? lookup(each.value, "ttl", 300) : null
  records = lookup(each.value, "alias", null) == null ? each.value.records : null
}

# -------------------------------------------------------------------------------
# DNSSEC (Optional)
# -------------------------------------------------------------------------------

resource "aws_route53_key_signing_key" "main" {
  count = var.enable_dnssec && var.create_hosted_zone ? 1 : 0

  hosted_zone_id             = local.zone_id
  key_management_service_arn = var.dnssec_kms_key_arn
  name                       = "${var.name_prefix}-dnssec-ksk"
}

resource "aws_route53_hosted_zone_dnssec" "main" {
  count = var.enable_dnssec && var.create_hosted_zone ? 1 : 0

  hosted_zone_id = local.zone_id

  depends_on = [aws_route53_key_signing_key.main]
}

# -------------------------------------------------------------------------------
# QUERY LOGGING
# -------------------------------------------------------------------------------

resource "aws_route53_query_log" "main" {
  count = var.enable_query_logging && var.create_hosted_zone ? 1 : 0

  cloudwatch_log_group_arn = var.query_log_group_arn
  zone_id                  = local.zone_id
}
