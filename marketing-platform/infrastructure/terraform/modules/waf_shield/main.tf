#------------------------------------------------------------------------------
# WAF & Shield Module - Main Configuration
# Terraform module for AWS WAF and Shield Advanced protection
#------------------------------------------------------------------------------

terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source                = "hashicorp/aws"
      version               = ">= 5.0"
      configuration_aliases = [aws.us_east_1]
    }
  }
}

#------------------------------------------------------------------------------
# Local Variables
#------------------------------------------------------------------------------

locals {
  cloudfront_web_acl_name = "${var.name_prefix}-cloudfront-waf"
  regional_web_acl_name   = "${var.name_prefix}-regional-waf"

  common_tags = merge(var.tags, {
    Module    = "waf_shield"
    ManagedBy = "terraform"
  })

  # Convert IP lists to /32 CIDR if needed
  block_ip_cidrs = [
    for ip in var.custom_ip_block_list :
    can(regex("/", ip)) ? ip : "${ip}/32"
  ]

  allow_ip_cidrs = [
    for ip in var.custom_ip_allow_list :
    can(regex("/", ip)) ? ip : "${ip}/32"
  ]
}

#------------------------------------------------------------------------------
# IP Sets for Custom Allow/Block Lists
#------------------------------------------------------------------------------

# CloudFront IP Block Set (us-east-1)
resource "aws_wafv2_ip_set" "cloudfront_block_list" {
  count = length(var.custom_ip_block_list) > 0 ? 1 : 0

  provider           = aws.us_east_1
  name               = "${var.name_prefix}-cloudfront-block-ips"
  description        = "IP addresses blocked from CloudFront distribution"
  scope              = "CLOUDFRONT"
  ip_address_version = "IPV4"
  addresses          = local.block_ip_cidrs

  tags = local.common_tags
}

# CloudFront IP Allow Set (us-east-1)
resource "aws_wafv2_ip_set" "cloudfront_allow_list" {
  count = length(var.custom_ip_allow_list) > 0 ? 1 : 0

  provider           = aws.us_east_1
  name               = "${var.name_prefix}-cloudfront-allow-ips"
  description        = "IP addresses allowed to bypass WAF rules for CloudFront"
  scope              = "CLOUDFRONT"
  ip_address_version = "IPV4"
  addresses          = local.allow_ip_cidrs

  tags = local.common_tags
}

# Regional IP Block Set
resource "aws_wafv2_ip_set" "regional_block_list" {
  count = length(var.custom_ip_block_list) > 0 ? 1 : 0

  name               = "${var.name_prefix}-regional-block-ips"
  description        = "IP addresses blocked from regional resources"
  scope              = "REGIONAL"
  ip_address_version = "IPV4"
  addresses          = local.block_ip_cidrs

  tags = local.common_tags
}

# Regional IP Allow Set
resource "aws_wafv2_ip_set" "regional_allow_list" {
  count = length(var.custom_ip_allow_list) > 0 ? 1 : 0

  name               = "${var.name_prefix}-regional-allow-ips"
  description        = "IP addresses allowed to bypass WAF rules for regional resources"
  scope              = "REGIONAL"
  ip_address_version = "IPV4"
  addresses          = local.allow_ip_cidrs

  tags = local.common_tags
}

#------------------------------------------------------------------------------
# CloudFront WAF Web ACL (us-east-1 - Global)
#------------------------------------------------------------------------------

resource "aws_wafv2_web_acl" "cloudfront" {
  provider = aws.us_east_1

  name        = local.cloudfront_web_acl_name
  description = "WAF Web ACL for CloudFront distributions"
  scope       = "CLOUDFRONT"

  default_action {
    allow {}
  }

  # Rule 1: Custom IP Allow List (highest priority - bypass all rules)
  dynamic "rule" {
    for_each = length(var.custom_ip_allow_list) > 0 ? [1] : []
    content {
      name     = "allow-custom-ips"
      priority = 0

      override_action {
        none {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.cloudfront_allow_list[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-cloudfront-allow-custom-ips"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 2: Custom IP Block List
  dynamic "rule" {
    for_each = length(var.custom_ip_block_list) > 0 ? [1] : []
    content {
      name     = "block-custom-ips"
      priority = 1

      action {
        block {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.cloudfront_block_list[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-cloudfront-block-custom-ips"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 3: Rate Limiting
  dynamic "rule" {
    for_each = var.enable_rate_limiting ? [1] : []
    content {
      name     = "rate-limit"
      priority = 10

      action {
        block {
          custom_response {
            response_code = 429
          }
        }
      }

      statement {
        rate_based_statement {
          limit              = var.rate_limit
          aggregate_key_type = "IP"
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-cloudfront-rate-limit"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 4: Geographic Blocking
  dynamic "rule" {
    for_each = var.enable_geo_blocking && length(var.blocked_countries) > 0 ? [1] : []
    content {
      name     = "geo-block"
      priority = 20

      action {
        block {
          custom_response {
            response_code = 403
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
        metric_name                = "${var.name_prefix}-cloudfront-geo-block"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 5: AWS IP Reputation List
  dynamic "rule" {
    for_each = var.enable_ip_reputation ? [1] : []
    content {
      name     = "aws-ip-reputation"
      priority = 30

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
        metric_name                = "${var.name_prefix}-cloudfront-ip-reputation"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 6: AWS Common Rule Set
  dynamic "rule" {
    for_each = var.enable_common_rule_set ? [1] : []
    content {
      name     = "aws-common-rules"
      priority = 40

      override_action {
        none {}
      }

      statement {
        managed_rule_group_statement {
          name        = "AWSManagedRulesCommonRuleSet"
          vendor_name = "AWS"
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-cloudfront-common-rules"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 7: AWS Known Bad Inputs
  dynamic "rule" {
    for_each = var.enable_known_bad_inputs ? [1] : []
    content {
      name     = "aws-known-bad-inputs"
      priority = 50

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
        metric_name                = "${var.name_prefix}-cloudfront-known-bad-inputs"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 8: SQL Injection Protection
  dynamic "rule" {
    for_each = var.enable_sql_injection ? [1] : []
    content {
      name     = "aws-sql-injection"
      priority = 60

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
        metric_name                = "${var.name_prefix}-cloudfront-sqli"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 9: Cross-Site Scripting (XSS) Protection
  dynamic "rule" {
    for_each = var.enable_xss ? [1] : []
    content {
      name     = "aws-xss"
      priority = 70

      override_action {
        none {}
      }

      statement {
        managed_rule_group_statement {
          # XSS rules are part of the Common Rule Set in newer AWS WAF
          # Using a custom rule for explicit XSS detection
          name        = "AWSManagedRulesCommonRuleSet"
          vendor_name = "AWS"

          # Only enable XSS-specific rules
          rule_action_override {
            name = "CrossSiteScripting_COOKIE"
            action_to_use {
              block {}
            }
          }
          rule_action_override {
            name = "CrossSiteScripting_QUERYARGUMENTS"
            action_to_use {
              block {}
            }
          }
          rule_action_override {
            name = "CrossSiteScripting_BODY"
            action_to_use {
              block {}
            }
          }
          rule_action_override {
            name = "CrossSiteScripting_URIPATH"
            action_to_use {
              block {}
            }
          }
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-cloudfront-xss"
        sampled_requests_enabled   = true
      }
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = local.cloudfront_web_acl_name
    sampled_requests_enabled   = true
  }

  tags = local.common_tags
}

#------------------------------------------------------------------------------
# Regional WAF Web ACL (API Gateway, ALB, etc.)
#------------------------------------------------------------------------------

resource "aws_wafv2_web_acl" "regional" {
  name        = local.regional_web_acl_name
  description = "WAF Web ACL for regional resources (API Gateway, ALB)"
  scope       = "REGIONAL"

  default_action {
    allow {}
  }

  # Rule 1: Custom IP Allow List (highest priority - bypass all rules)
  dynamic "rule" {
    for_each = length(var.custom_ip_allow_list) > 0 ? [1] : []
    content {
      name     = "allow-custom-ips"
      priority = 0

      override_action {
        none {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.regional_allow_list[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-regional-allow-custom-ips"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 2: Custom IP Block List
  dynamic "rule" {
    for_each = length(var.custom_ip_block_list) > 0 ? [1] : []
    content {
      name     = "block-custom-ips"
      priority = 1

      action {
        block {}
      }

      statement {
        ip_set_reference_statement {
          arn = aws_wafv2_ip_set.regional_block_list[0].arn
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-regional-block-custom-ips"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 3: Rate Limiting
  dynamic "rule" {
    for_each = var.enable_rate_limiting ? [1] : []
    content {
      name     = "rate-limit"
      priority = 10

      action {
        block {
          custom_response {
            response_code = 429
          }
        }
      }

      statement {
        rate_based_statement {
          limit              = var.rate_limit
          aggregate_key_type = "IP"
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-regional-rate-limit"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 4: Geographic Blocking
  dynamic "rule" {
    for_each = var.enable_geo_blocking && length(var.blocked_countries) > 0 ? [1] : []
    content {
      name     = "geo-block"
      priority = 20

      action {
        block {
          custom_response {
            response_code = 403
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
        metric_name                = "${var.name_prefix}-regional-geo-block"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 5: AWS IP Reputation List
  dynamic "rule" {
    for_each = var.enable_ip_reputation ? [1] : []
    content {
      name     = "aws-ip-reputation"
      priority = 30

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
        metric_name                = "${var.name_prefix}-regional-ip-reputation"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 6: AWS Common Rule Set
  dynamic "rule" {
    for_each = var.enable_common_rule_set ? [1] : []
    content {
      name     = "aws-common-rules"
      priority = 40

      override_action {
        none {}
      }

      statement {
        managed_rule_group_statement {
          name        = "AWSManagedRulesCommonRuleSet"
          vendor_name = "AWS"
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-regional-common-rules"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 7: AWS Known Bad Inputs
  dynamic "rule" {
    for_each = var.enable_known_bad_inputs ? [1] : []
    content {
      name     = "aws-known-bad-inputs"
      priority = 50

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
        metric_name                = "${var.name_prefix}-regional-known-bad-inputs"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 8: SQL Injection Protection
  dynamic "rule" {
    for_each = var.enable_sql_injection ? [1] : []
    content {
      name     = "aws-sql-injection"
      priority = 60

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
        metric_name                = "${var.name_prefix}-regional-sqli"
        sampled_requests_enabled   = true
      }
    }
  }

  # Rule 9: Cross-Site Scripting (XSS) Protection
  dynamic "rule" {
    for_each = var.enable_xss ? [1] : []
    content {
      name     = "aws-xss"
      priority = 70

      override_action {
        none {}
      }

      statement {
        managed_rule_group_statement {
          name        = "AWSManagedRulesCommonRuleSet"
          vendor_name = "AWS"

          # Only enable XSS-specific rules
          rule_action_override {
            name = "CrossSiteScripting_COOKIE"
            action_to_use {
              block {}
            }
          }
          rule_action_override {
            name = "CrossSiteScripting_QUERYARGUMENTS"
            action_to_use {
              block {}
            }
          }
          rule_action_override {
            name = "CrossSiteScripting_BODY"
            action_to_use {
              block {}
            }
          }
          rule_action_override {
            name = "CrossSiteScripting_URIPATH"
            action_to_use {
              block {}
            }
          }
        }
      }

      visibility_config {
        cloudwatch_metrics_enabled = true
        metric_name                = "${var.name_prefix}-regional-xss"
        sampled_requests_enabled   = true
      }
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = local.regional_web_acl_name
    sampled_requests_enabled   = true
  }

  tags = local.common_tags
}

#------------------------------------------------------------------------------
# WAF Logging Configuration
#------------------------------------------------------------------------------

# CloudWatch Log Group for CloudFront WAF (must be in us-east-1)
resource "aws_cloudwatch_log_group" "cloudfront_waf" {
  count = var.enable_logging ? 1 : 0

  provider = aws.us_east_1

  # WAF logging requires the log group name to start with "aws-waf-logs-"
  name              = "aws-waf-logs-${local.cloudfront_web_acl_name}"
  retention_in_days = var.log_retention_days

  tags = local.common_tags
}

# CloudWatch Log Group for Regional WAF
resource "aws_cloudwatch_log_group" "regional_waf" {
  count = var.enable_logging ? 1 : 0

  # WAF logging requires the log group name to start with "aws-waf-logs-"
  name              = "aws-waf-logs-${local.regional_web_acl_name}"
  retention_in_days = var.log_retention_days

  tags = local.common_tags
}

# CloudFront WAF Logging Configuration
resource "aws_wafv2_web_acl_logging_configuration" "cloudfront" {
  count = var.enable_logging ? 1 : 0

  provider = aws.us_east_1

  log_destination_configs = [aws_cloudwatch_log_group.cloudfront_waf[0].arn]
  resource_arn            = aws_wafv2_web_acl.cloudfront.arn

  logging_filter {
    default_behavior = "KEEP"

    filter {
      behavior = "KEEP"

      condition {
        action_condition {
          action = "BLOCK"
        }
      }

      requirement = "MEETS_ANY"
    }

    filter {
      behavior = "KEEP"

      condition {
        action_condition {
          action = "COUNT"
        }
      }

      requirement = "MEETS_ANY"
    }
  }
}

# Regional WAF Logging Configuration
resource "aws_wafv2_web_acl_logging_configuration" "regional" {
  count = var.enable_logging ? 1 : 0

  log_destination_configs = [aws_cloudwatch_log_group.regional_waf[0].arn]
  resource_arn            = aws_wafv2_web_acl.regional.arn

  logging_filter {
    default_behavior = "KEEP"

    filter {
      behavior = "KEEP"

      condition {
        action_condition {
          action = "BLOCK"
        }
      }

      requirement = "MEETS_ANY"
    }

    filter {
      behavior = "KEEP"

      condition {
        action_condition {
          action = "COUNT"
        }
      }

      requirement = "MEETS_ANY"
    }
  }
}

#------------------------------------------------------------------------------
# AWS Shield Advanced (Optional - Production Use)
#------------------------------------------------------------------------------

# Shield Advanced Subscription
resource "aws_shield_subscription" "main" {
  count = var.enable_shield_advanced ? 1 : 0

  skip_destroy = true # Prevent accidental subscription cancellation
}

# Shield Advanced Protection for CloudFront Web ACL
resource "aws_shield_protection" "cloudfront_waf" {
  count = var.enable_shield_advanced ? 1 : 0

  name         = "${var.name_prefix}-cloudfront-waf-protection"
  resource_arn = aws_wafv2_web_acl.cloudfront.arn

  tags = local.common_tags

  depends_on = [aws_shield_subscription.main]
}

# Shield Advanced Protection for Regional Web ACL
resource "aws_shield_protection" "regional_waf" {
  count = var.enable_shield_advanced ? 1 : 0

  name         = "${var.name_prefix}-regional-waf-protection"
  resource_arn = aws_wafv2_web_acl.regional.arn

  tags = local.common_tags

  depends_on = [aws_shield_subscription.main]
}

# Shield Protection Group for coordinated DDoS response
resource "aws_shield_protection_group" "main" {
  count = var.enable_shield_advanced ? 1 : 0

  protection_group_id = "${var.name_prefix}-waf-protection-group"
  aggregation         = "MAX"
  pattern             = "BY_RESOURCE_TYPE"
  resource_type       = "CLOUDFRONT_DISTRIBUTION"

  tags = local.common_tags

  depends_on = [aws_shield_subscription.main]
}
