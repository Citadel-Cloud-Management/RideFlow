# ===========================================
# RideFlow Enhanced WAF Module (AWS WAF v2)
# Comprehensive protection with managed rules,
# rate limiting, bot control, geo-blocking,
# and custom rules for ride-hailing platform
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "waf-enhanced"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# IP SETS
# ===========================================

resource "aws_wafv2_ip_set" "allowlist" {
  count = length(var.allowlist_ips) > 0 ? 1 : 0

  name               = "${var.resource_prefix}-allowlist"
  description        = "Allowed IP addresses that bypass WAF rules"
  scope              = var.scope
  ip_address_version = "IPV4"
  addresses          = var.allowlist_ips

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-allowlist"
  })
}

resource "aws_wafv2_ip_set" "blocklist" {
  count = length(var.blocklist_ips) > 0 ? 1 : 0

  name               = "${var.resource_prefix}-blocklist"
  description        = "Blocked IP addresses"
  scope              = var.scope
  ip_address_version = "IPV4"
  addresses          = var.blocklist_ips

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-blocklist"
  })
}

resource "aws_wafv2_ip_set" "allowlist_ipv6" {
  count = length(var.allowlist_ipv6) > 0 ? 1 : 0

  name               = "${var.resource_prefix}-allowlist-ipv6"
  description        = "Allowed IPv6 addresses that bypass WAF rules"
  scope              = var.scope
  ip_address_version = "IPV6"
  addresses          = var.allowlist_ipv6

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-allowlist-ipv6"
  })
}

# ===========================================
# REGEX PATTERN SET — Suspicious Headers
# ===========================================

resource "aws_wafv2_regex_pattern_set" "suspicious_headers" {
  name        = "${var.resource_prefix}-suspicious-headers"
  description = "Patterns matching suspicious User-Agent and header values"
  scope       = var.scope

  dynamic "regular_expression" {
    for_each = var.suspicious_header_patterns
    content {
      regex_string = regular_expression.value
    }
  }

  tags = local.default_tags
}

# ===========================================
# WEB ACL
# ===========================================

resource "aws_wafv2_web_acl" "main" {
  name        = "${var.resource_prefix}-waf-enhanced"
  description = "Enhanced WAF for RideFlow ${var.environment}"
  scope       = var.scope

  default_action {
    allow {}
  }

  # =========================================
  # Priority 0: IP Allowlist (highest priority)
  # =========================================
  dynamic "rule" {
    for_each = length(var.allowlist_ips) > 0 ? [1] : []
    content {
      name     = "IPAllowlist"
      priority = 0

      action {
        allow {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.allowlist[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-ip-allowlist"
        sampled_requests_enabled   = true
      }
    }
  }

  # =========================================
  # Priority 1: IP Blocklist
  # =========================================
  dynamic "rule" {
    for_each = length(var.blocklist_ips) > 0 ? [1] : []
    content {
      name     = "IPBlocklist"
      priority = 1

      action {
        block {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.blocklist[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-ip-blocklist"
        sampled_requests_enabled   = true
      }
    }
  }

  # =========================================
  # Priority 2: Global Rate Limit
  # 2000 requests per 5 minutes per IP
  # =========================================
  rule {
    name     = "GlobalRateLimit"
    priority = 2

    action {
      block {
        custom_response {
          response_code = 429
          custom_response_body_key = "rate-limited"
        }
      }
    }

    statement {
      rate_based_statement {
        limit              = var.global_rate_limit
        aggregate_key_type = "IP"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-global-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Priority 3: Auth Login Rate Limit
  # 10 requests per minute (50 per 5 min) per IP
  # =========================================
  rule {
    name     = "AuthLoginRateLimit"
    priority = 3

    action {
      block {
        custom_response {
          response_code = 429
          custom_response_body_key = "rate-limited"
        }
      }
    }

    statement {
      rate_based_statement {
        limit              = var.auth_rate_limit
        aggregate_key_type = "IP"

        scope_down_statement {
          byte_match_statement {
            search_string = "/auth/login"
            field_to_match {
              uri_path {}
            }
            text_transformation {
              priority = 0
              type     = "LOWERCASE"
            }
            positional_constraint = "CONTAINS"
          }
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-auth-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Priority 4: Geo-blocking (sanctioned countries)
  # =========================================
  dynamic "rule" {
    for_each = length(var.blocked_countries) > 0 ? [1] : []
    content {
      name     = "GeoBlock"
      priority = 4

      action {
        block {
          custom_response {
            response_code = 403
            custom_response_body_key = "geo-blocked"
          }
        }
      }

      statement {
        geo_match_statement {
          country_codes = var.blocked_countries
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-geo-block"
        sampled_requests_enabled   = true
      }
    }
  }

  # =========================================
  # Priority 5: IP Reputation List
  # =========================================
  rule {
    name     = "AWSIPReputationList"
    priority = 5

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesAmazonIpReputationList"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-ip-reputation"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Priority 6: Common Rule Set
  # =========================================
  rule {
    name     = "AWSCommonRuleSet"
    priority = 6

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"

        dynamic "rule_action_override" {
          for_each = var.common_rule_exclusions
          content {
            name = rule_action_override.value
            action_to_use {
              count {}
            }
          }
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-common-rules"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Priority 7: Known Bad Inputs
  # =========================================
  rule {
    name     = "AWSKnownBadInputs"
    priority = 7

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesKnownBadInputsRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-bad-inputs"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Priority 8: SQL Injection Prevention
  # =========================================
  rule {
    name     = "AWSSQLInjection"
    priority = 8

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesSQLiRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-sqli"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Priority 9: Bot Control (targeted)
  # =========================================
  dynamic "rule" {
    for_each = var.enable_bot_control ? [1] : []
    content {
      name     = "AWSBotControl"
      priority = 9

      override_action {
        none {}
      }

      statement {
        managed_rule_group_statement {
          name        = "AWSManagedRulesBotControlRuleSet"
          vendor_name = "AWS"

          managed_rule_group_configs {
            aws_managed_rules_bot_control_rule_set {
              inspection_level = var.bot_control_inspection_level
            }
          }

          # Exclude common verified bots from blocking
          dynamic "rule_action_override" {
            for_each = var.bot_control_exclusions
            content {
              name = rule_action_override.value
              action_to_use {
                count {}
              }
            }
          }
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-bot-control"
        sampled_requests_enabled   = true
      }
    }
  }

  # =========================================
  # Priority 10: Suspicious Headers
  # =========================================
  rule {
    name     = "SuspiciousHeaders"
    priority = 10

    action {
      block {}
    }

    statement {
      regex_pattern_set_reference_statement {
        arn = aws_wafv2_regex_pattern_set.suspicious_headers.arn
        field_to_match {
          single_header {
            name = "user-agent"
          }
        }
        text_transformation {
          priority = 0
          type     = "LOWERCASE"
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-suspicious-headers"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Priority 11: Size Constraint (body < 10MB)
  # =========================================
  rule {
    name     = "BodySizeConstraint"
    priority = 11

    action {
      block {
        custom_response {
          response_code = 413
          custom_response_body_key = "body-too-large"
        }
      }
    }

    statement {
      size_constraint_statement {
        field_to_match {
          body {
            oversize_handling = "MATCH"
          }
        }
        comparison_operator = "GT"
        size                = var.max_body_size_bytes
        text_transformation {
          priority = 0
          type     = "NONE"
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-body-size"
      sampled_requests_enabled   = true
    }
  }

  # =========================================
  # Custom Response Bodies
  # =========================================
  custom_response_body {
    key          = "rate-limited"
    content      = "{\"success\":false,\"error\":{\"code\":\"RATE_LIMITED\",\"message\":\"Too many requests. Please try again later.\"}}"
    content_type = "APPLICATION_JSON"
  }

  custom_response_body {
    key          = "geo-blocked"
    content      = "{\"success\":false,\"error\":{\"code\":\"GEO_BLOCKED\",\"message\":\"Service is not available in your region.\"}}"
    content_type = "APPLICATION_JSON"
  }

  custom_response_body {
    key          = "body-too-large"
    content      = "{\"success\":false,\"error\":{\"code\":\"PAYLOAD_TOO_LARGE\",\"message\":\"Request body exceeds maximum allowed size.\"}}"
    content_type = "APPLICATION_JSON"
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.resource_prefix}-waf-enhanced"
    sampled_requests_enabled   = true
  }

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-waf-enhanced"
  })
}

# ===========================================
# WAF LOGGING
# ===========================================

resource "aws_cloudwatch_log_group" "waf" {
  count = var.enable_logging ? 1 : 0

  # WAF log group names must start with aws-waf-logs-
  name              = "aws-waf-logs-${var.resource_prefix}-enhanced"
  retention_in_days = var.log_retention_days

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-waf-enhanced-logs"
  })
}

resource "aws_wafv2_web_acl_logging_configuration" "main" {
  count = var.enable_logging ? 1 : 0

  log_destination_configs = [aws_cloudwatch_log_group.waf[0].arn]
  resource_arn            = aws_wafv2_web_acl.main.arn

  # Log only blocked and counted requests (sampled)
  logging_filter {
    default_behavior = "DROP"

    filter {
      behavior    = "KEEP"
      requirement = "MEETS_ANY"

      condition {
        action_condition {
          action = "BLOCK"
        }
      }

      condition {
        action_condition {
          action = "COUNT"
        }
      }
    }
  }

  # Redact sensitive headers from logs
  redacted_fields {
    single_header {
      name = "authorization"
    }
  }

  redacted_fields {
    single_header {
      name = "cookie"
    }
  }

  redacted_fields {
    single_header {
      name = "x-api-key"
    }
  }
}

# ===========================================
# WAF ASSOCIATION (for REGIONAL scope ALBs)
# ===========================================

resource "aws_wafv2_web_acl_association" "main" {
  for_each = var.scope == "REGIONAL" ? toset(var.associated_resource_arns) : toset([])

  resource_arn = each.value
  web_acl_arn  = aws_wafv2_web_acl.main.arn
}

# ===========================================
# CLOUDWATCH ALARMS
# ===========================================

resource "aws_cloudwatch_metric_alarm" "blocked_requests_high" {
  count = var.alarm_sns_topic_arn != "" ? 1 : 0

  alarm_name          = "${var.resource_prefix}-waf-blocked-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "BlockedRequests"
  namespace           = "AWS/WAFV2"
  period              = 300
  statistic           = "Sum"
  threshold           = var.alarm_blocked_threshold
  alarm_description   = "WAF blocked requests exceeded threshold - potential attack"
  treat_missing_data  = "notBreaching"

  dimensions = {
    WebACL = aws_wafv2_web_acl.main.name
    Region = var.scope == "CLOUDFRONT" ? "Global" : data.aws_region.current.name
    Rule   = "ALL"
  }

  alarm_actions = [var.alarm_sns_topic_arn]
  ok_actions    = [var.alarm_sns_topic_arn]

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "rate_limited_high" {
  count = var.alarm_sns_topic_arn != "" ? 1 : 0

  alarm_name          = "${var.resource_prefix}-waf-rate-limited-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "BlockedRequests"
  namespace           = "AWS/WAFV2"
  period              = 300
  statistic           = "Sum"
  threshold           = var.alarm_rate_limit_threshold
  alarm_description   = "WAF rate limit blocks exceeded threshold - brute force or DDoS"
  treat_missing_data  = "notBreaching"

  dimensions = {
    WebACL = aws_wafv2_web_acl.main.name
    Region = var.scope == "CLOUDFRONT" ? "Global" : data.aws_region.current.name
    Rule   = "GlobalRateLimit"
  }

  alarm_actions = [var.alarm_sns_topic_arn]
  ok_actions    = [var.alarm_sns_topic_arn]

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "auth_brute_force" {
  count = var.alarm_sns_topic_arn != "" ? 1 : 0

  alarm_name          = "${var.resource_prefix}-waf-auth-brute-force"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "BlockedRequests"
  namespace           = "AWS/WAFV2"
  period              = 300
  statistic           = "Sum"
  threshold           = var.alarm_auth_brute_force_threshold
  alarm_description   = "Auth endpoint rate limit triggered - brute force attempt"
  treat_missing_data  = "notBreaching"

  dimensions = {
    WebACL = aws_wafv2_web_acl.main.name
    Region = var.scope == "CLOUDFRONT" ? "Global" : data.aws_region.current.name
    Rule   = "AuthLoginRateLimit"
  }

  alarm_actions = [var.alarm_sns_topic_arn]
  ok_actions    = [var.alarm_sns_topic_arn]

  tags = local.default_tags
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_region" "current" {}
