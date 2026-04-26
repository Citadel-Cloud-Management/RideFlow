# ===========================================
# RideFlow WAF Module
# AWS WAF Web ACL Rules and Configuration
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "waf"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# WAF WEB ACL
# ===========================================

resource "aws_wafv2_web_acl" "main" {
  name        = "${var.resource_prefix}-waf"
  description = "WAF Web ACL for RideFlow ${var.environment}"
  scope       = var.scope

  default_action {
    allow {}
  }

  # ===========================================
  # Rate Limiting Rule
  # ===========================================
  rule {
    name     = "RateLimitRule"
    priority = 1

    action {
      block {}
    }

    statement {
      rate_based_statement {
        limit              = var.rate_limit
        aggregate_key_type = "IP"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  # ===========================================
  # IP Reputation - Block known bad IPs
  # ===========================================
  rule {
    name     = "AWSManagedIPReputationList"
    priority = 2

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

  # ===========================================
  # Common Rule Set (XSS, Bad Input, etc.)
  # ===========================================
  rule {
    name     = "AWSManagedRulesCommonRuleSet"
    priority = 3

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"

        # Exclude rules that may cause false positives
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

  # ===========================================
  # Known Bad Inputs Rule Set
  # ===========================================
  rule {
    name     = "AWSManagedKnownBadInputsRuleSet"
    priority = 4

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

  # ===========================================
  # SQL Injection Prevention
  # ===========================================
  rule {
    name     = "AWSManagedRulesSQLiRuleSet"
    priority = 5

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

  # ===========================================
  # Linux OS Protection
  # ===========================================
  rule {
    name     = "AWSManagedRulesLinuxRuleSet"
    priority = 6

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesLinuxRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-linux"
      sampled_requests_enabled   = true
    }
  }

  # ===========================================
  # Bot Control (Optional)
  # ===========================================
  dynamic "rule" {
    for_each = var.enable_bot_control ? [1] : []
    content {
      name     = "AWSManagedBotControlRuleSet"
      priority = 7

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
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-bot-control"
        sampled_requests_enabled   = true
      }
    }
  }

  # ===========================================
  # Geo Restriction (Optional)
  # ===========================================
  dynamic "rule" {
    for_each = length(var.blocked_countries) > 0 ? [1] : []
    content {
      name     = "GeoBlockRule"
      priority = 8

      action {
        block {}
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

  # ===========================================
  # IP Whitelist Rule
  # ===========================================
  dynamic "rule" {
    for_each = length(var.whitelisted_ips) > 0 ? [1] : []
    content {
      name     = "IPWhitelistRule"
      priority = 0  # Highest priority

      action {
        allow {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.whitelist[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-ip-whitelist"
        sampled_requests_enabled   = true
      }
    }
  }

  # ===========================================
  # IP Blacklist Rule
  # ===========================================
  dynamic "rule" {
    for_each = length(var.blacklisted_ips) > 0 ? [1] : []
    content {
      name     = "IPBlacklistRule"
      priority = 10

      action {
        block {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.blacklist[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-ip-blacklist"
        sampled_requests_enabled   = true
      }
    }
  }

  # ===========================================
  # Size Constraint Rule (Large Request Bodies)
  # ===========================================
  rule {
    name     = "SizeConstraintRule"
    priority = 11

    action {
      block {}
    }

    statement {
      size_constraint_statement {
        field_to_match {
          body {
            oversize_handling = "MATCH"
          }
        }
        comparison_operator = "GT"
        size                = var.max_request_body_size
        text_transformation {
          priority = 0
          type     = "NONE"
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${var.resource_prefix}-size-constraint"
      sampled_requests_enabled   = true
    }
  }

  # ===========================================
  # Custom String Match Rules
  # ===========================================
  dynamic "rule" {
    for_each = var.custom_block_patterns
    content {
      name     = "CustomBlock-${rule.key}"
      priority = 20 + rule.key

      action {
        block {}
      }

      statement {
        byte_match_statement {
          search_string = rule.value.pattern
          field_to_match {
            dynamic "uri_path" {
              for_each = rule.value.field == "uri" ? [1] : []
              content {}
            }
            dynamic "query_string" {
              for_each = rule.value.field == "query" ? [1] : []
              content {}
            }
            dynamic "body" {
              for_each = rule.value.field == "body" ? [1] : []
              content {
                oversize_handling = "CONTINUE"
              }
            }
          }
          text_transformation {
            priority = 0
            type     = "LOWERCASE"
          }
          positional_constraint = "CONTAINS"
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.resource_prefix}-custom-${rule.key}"
        sampled_requests_enabled   = true
      }
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${var.resource_prefix}-waf"
    sampled_requests_enabled   = true
  }

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-waf"
  })
}

# ===========================================
# IP SETS
# ===========================================

resource "aws_wafv2_ip_set" "whitelist" {
  count = length(var.whitelisted_ips) > 0 ? 1 : 0

  name               = "${var.resource_prefix}-whitelist"
  description        = "Whitelisted IP addresses"
  scope              = var.scope
  ip_address_version = "IPV4"
  addresses          = var.whitelisted_ips

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-whitelist"
  })
}

resource "aws_wafv2_ip_set" "blacklist" {
  count = length(var.blacklisted_ips) > 0 ? 1 : 0

  name               = "${var.resource_prefix}-blacklist"
  description        = "Blacklisted IP addresses"
  scope              = var.scope
  ip_address_version = "IPV4"
  addresses          = var.blacklisted_ips

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-blacklist"
  })
}

# ===========================================
# WAF LOGGING
# ===========================================

resource "aws_wafv2_web_acl_logging_configuration" "main" {
  count = var.enable_logging ? 1 : 0

  log_destination_configs = [aws_cloudwatch_log_group.waf[0].arn]
  resource_arn            = aws_wafv2_web_acl.main.arn

  dynamic "logging_filter" {
    for_each = var.log_filtered_headers ? [1] : []
    content {
      default_behavior = "KEEP"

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
  }

  dynamic "redacted_fields" {
    for_each = var.redacted_fields
    content {
      dynamic "single_header" {
        for_each = redacted_fields.value.type == "header" ? [1] : []
        content {
          name = redacted_fields.value.name
        }
      }
    }
  }
}

resource "aws_cloudwatch_log_group" "waf" {
  count = var.enable_logging ? 1 : 0

  # WAF log group names must start with aws-waf-logs-
  name              = "aws-waf-logs-${var.resource_prefix}"
  retention_in_days = var.log_retention_days

  tags = merge(local.default_tags, {
    Name = "${var.resource_prefix}-waf-logs"
  })
}

# ===========================================
# WAF ASSOCIATION (for ALB/API Gateway)
# ===========================================

resource "aws_wafv2_web_acl_association" "main" {
  for_each = toset(var.associated_resources)

  resource_arn = each.value
  web_acl_arn  = aws_wafv2_web_acl.main.arn
}

# ===========================================
# CLOUDWATCH ALARMS
# ===========================================

resource "aws_cloudwatch_metric_alarm" "blocked_requests" {
  alarm_name          = "${var.resource_prefix}-waf-blocked-requests"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "BlockedRequests"
  namespace           = "AWS/WAFV2"
  period              = 300
  statistic           = "Sum"
  threshold           = var.alarm_blocked_threshold
  alarm_description   = "WAF blocked request count exceeded threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    WebACL = aws_wafv2_web_acl.main.name
    Region = data.aws_region.current.name
    Rule   = "ALL"
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}

resource "aws_cloudwatch_metric_alarm" "rate_limited_requests" {
  alarm_name          = "${var.resource_prefix}-waf-rate-limited"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "BlockedRequests"
  namespace           = "AWS/WAFV2"
  period              = 300
  statistic           = "Sum"
  threshold           = var.alarm_rate_limit_threshold
  alarm_description   = "WAF rate limit blocked request count exceeded threshold"
  treat_missing_data  = "notBreaching"

  dimensions = {
    WebACL = aws_wafv2_web_acl.main.name
    Region = data.aws_region.current.name
    Rule   = "RateLimitRule"
  }

  alarm_actions = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []
  ok_actions    = var.alarm_sns_topic_arn != "" ? [var.alarm_sns_topic_arn] : []

  tags = local.default_tags
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_region" "current" {}
