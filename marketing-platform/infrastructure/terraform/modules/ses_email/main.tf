# ===============================================================================
# SES EMAIL MODULE - Amazon Simple Email Service
# Marketing SaaS Platform - AWS Native Only
# ===============================================================================

# -------------------------------------------------------------------------------
# DATA SOURCES
# -------------------------------------------------------------------------------

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  domain_parts   = split(".", var.domain_name)
  root_domain    = length(local.domain_parts) > 2 ? join(".", slice(local.domain_parts, length(local.domain_parts) - 2, length(local.domain_parts))) : var.domain_name

  default_tags = {
    Module    = "ses_email"
    Service   = "email"
    ManagedBy = "terraform"
  }

  tags = merge(local.default_tags, var.tags)
}

# -------------------------------------------------------------------------------
# SES DOMAIN IDENTITY
# -------------------------------------------------------------------------------

resource "aws_ses_domain_identity" "main" {
  domain = var.domain_name
}

resource "aws_ses_domain_identity_verification" "main" {
  count  = var.enable_verification ? 1 : 0
  domain = aws_ses_domain_identity.main.id

  depends_on = [aws_route53_record.ses_verification]
}

# -------------------------------------------------------------------------------
# SES DOMAIN DKIM
# -------------------------------------------------------------------------------

resource "aws_ses_domain_dkim" "main" {
  domain = aws_ses_domain_identity.main.domain
}

# Route53 DKIM Records
resource "aws_route53_record" "dkim" {
  count   = var.create_route53_records ? 3 : 0
  zone_id = var.route53_zone_id
  name    = "${aws_ses_domain_dkim.main.dkim_tokens[count.index]}._domainkey"
  type    = "CNAME"
  ttl     = 600
  records = ["${aws_ses_domain_dkim.main.dkim_tokens[count.index]}.dkim.amazonses.com"]
}

# -------------------------------------------------------------------------------
# SES DOMAIN VERIFICATION (TXT Record)
# -------------------------------------------------------------------------------

resource "aws_route53_record" "ses_verification" {
  count   = var.create_route53_records ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "_amazonses.${var.domain_name}"
  type    = "TXT"
  ttl     = 600
  records = [aws_ses_domain_identity.main.verification_token]
}

# -------------------------------------------------------------------------------
# SPF RECORD
# -------------------------------------------------------------------------------

resource "aws_route53_record" "spf" {
  count   = var.create_route53_records && var.enable_spf ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.domain_name
  type    = "TXT"
  ttl     = 600
  records = [var.spf_record]
}

# -------------------------------------------------------------------------------
# DMARC RECORD
# -------------------------------------------------------------------------------

resource "aws_route53_record" "dmarc" {
  count   = var.create_route53_records && var.enable_dmarc ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "_dmarc.${var.domain_name}"
  type    = "TXT"
  ttl     = 600
  records = [var.dmarc_record]
}

# -------------------------------------------------------------------------------
# SES MAIL FROM DOMAIN
# -------------------------------------------------------------------------------

resource "aws_ses_domain_mail_from" "main" {
  count                  = var.enable_mail_from ? 1 : 0
  domain                 = aws_ses_domain_identity.main.domain
  mail_from_domain       = "${var.mail_from_subdomain}.${var.domain_name}"
  behavior_on_mx_failure = var.mail_from_behavior_on_failure
}

# Mail From MX Record
resource "aws_route53_record" "mail_from_mx" {
  count   = var.create_route53_records && var.enable_mail_from ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "${var.mail_from_subdomain}.${var.domain_name}"
  type    = "MX"
  ttl     = 600
  records = ["10 feedback-smtp.${data.aws_region.current.name}.amazonses.com"]
}

# Mail From SPF Record
resource "aws_route53_record" "mail_from_spf" {
  count   = var.create_route53_records && var.enable_mail_from ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "${var.mail_from_subdomain}.${var.domain_name}"
  type    = "TXT"
  ttl     = 600
  records = ["v=spf1 include:amazonses.com ~all"]
}

# -------------------------------------------------------------------------------
# SES CONFIGURATION SET
# -------------------------------------------------------------------------------

resource "aws_ses_configuration_set" "main" {
  name                       = "${var.name_prefix}-config-set"
  reputation_metrics_enabled = var.enable_reputation_metrics
  sending_enabled            = var.enable_sending

  dynamic "delivery_options" {
    for_each = var.tls_policy != null ? [1] : []
    content {
      tls_policy = var.tls_policy
    }
  }

  dynamic "tracking_options" {
    for_each = var.custom_redirect_domain != null ? [1] : []
    content {
      custom_redirect_domain = var.custom_redirect_domain
    }
  }
}

# -------------------------------------------------------------------------------
# SES EVENT DESTINATIONS - SNS
# -------------------------------------------------------------------------------

resource "aws_ses_event_destination" "sns" {
  for_each = var.sns_event_destinations

  name                   = each.key
  configuration_set_name = aws_ses_configuration_set.main.name
  enabled                = lookup(each.value, "enabled", true)
  matching_types         = each.value.matching_types

  sns_destination {
    topic_arn = each.value.topic_arn
  }
}

# -------------------------------------------------------------------------------
# SES EVENT DESTINATIONS - CloudWatch
# -------------------------------------------------------------------------------

resource "aws_ses_event_destination" "cloudwatch" {
  for_each = var.cloudwatch_event_destinations

  name                   = each.key
  configuration_set_name = aws_ses_configuration_set.main.name
  enabled                = lookup(each.value, "enabled", true)
  matching_types         = each.value.matching_types

  cloudwatch_destination {
    default_value  = each.value.default_value
    dimension_name = each.value.dimension_name
    value_source   = each.value.value_source
  }
}

# -------------------------------------------------------------------------------
# SES EVENT DESTINATIONS - Kinesis Firehose
# -------------------------------------------------------------------------------

resource "aws_ses_event_destination" "kinesis" {
  for_each = var.kinesis_event_destinations

  name                   = each.key
  configuration_set_name = aws_ses_configuration_set.main.name
  enabled                = lookup(each.value, "enabled", true)
  matching_types         = each.value.matching_types

  kinesis_destination {
    stream_arn = each.value.stream_arn
    role_arn   = each.value.role_arn
  }
}

# -------------------------------------------------------------------------------
# SES EMAIL IDENTITY (For individual email addresses)
# -------------------------------------------------------------------------------

resource "aws_ses_email_identity" "emails" {
  for_each = toset(var.email_identities)
  email    = each.value
}

# -------------------------------------------------------------------------------
# SES RECEIPT RULE SET (For receiving emails)
# -------------------------------------------------------------------------------

resource "aws_ses_receipt_rule_set" "main" {
  count        = var.enable_receiving ? 1 : 0
  rule_set_name = "${var.name_prefix}-receipt-rules"
}

resource "aws_ses_active_receipt_rule_set" "main" {
  count        = var.enable_receiving && var.activate_receipt_rules ? 1 : 0
  rule_set_name = aws_ses_receipt_rule_set.main[0].rule_set_name
}

# -------------------------------------------------------------------------------
# SES RECEIPT RULES
# -------------------------------------------------------------------------------

resource "aws_ses_receipt_rule" "rules" {
  for_each = var.enable_receiving ? var.receipt_rules : {}

  name          = each.key
  rule_set_name = aws_ses_receipt_rule_set.main[0].rule_set_name
  recipients    = each.value.recipients
  enabled       = lookup(each.value, "enabled", true)
  scan_enabled  = lookup(each.value, "scan_enabled", true)
  tls_policy    = lookup(each.value, "tls_policy", "Require")

  # S3 Action
  dynamic "s3_action" {
    for_each = lookup(each.value, "s3_action", null) != null ? [each.value.s3_action] : []
    content {
      bucket_name       = s3_action.value.bucket_name
      object_key_prefix = lookup(s3_action.value, "object_key_prefix", "")
      kms_key_arn       = lookup(s3_action.value, "kms_key_arn", null)
      position          = s3_action.value.position
    }
  }

  # SNS Action
  dynamic "sns_action" {
    for_each = lookup(each.value, "sns_action", null) != null ? [each.value.sns_action] : []
    content {
      topic_arn = sns_action.value.topic_arn
      position  = sns_action.value.position
      encoding  = lookup(sns_action.value, "encoding", "UTF-8")
    }
  }

  # Lambda Action
  dynamic "lambda_action" {
    for_each = lookup(each.value, "lambda_action", null) != null ? [each.value.lambda_action] : []
    content {
      function_arn    = lambda_action.value.function_arn
      invocation_type = lookup(lambda_action.value, "invocation_type", "Event")
      position        = lambda_action.value.position
    }
  }

  # Stop Action
  dynamic "stop_action" {
    for_each = lookup(each.value, "stop_action", null) != null ? [each.value.stop_action] : []
    content {
      scope    = stop_action.value.scope
      position = stop_action.value.position
    }
  }

  depends_on = [aws_ses_receipt_rule_set.main]
}

# -------------------------------------------------------------------------------
# SES TEMPLATES
# -------------------------------------------------------------------------------

resource "aws_ses_template" "templates" {
  for_each = var.email_templates

  name    = "${var.name_prefix}-${each.key}"
  subject = each.value.subject
  html    = lookup(each.value, "html", null)
  text    = lookup(each.value, "text", null)
}

# -------------------------------------------------------------------------------
# IAM ROLE FOR SES SENDING
# -------------------------------------------------------------------------------

resource "aws_iam_role" "ses_sending" {
  count = var.create_sending_role ? 1 : 0
  name  = "${var.name_prefix}-ses-sending-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          Service = var.sending_role_principals
        }
      }
    ]
  })

  tags = local.tags
}

resource "aws_iam_role_policy" "ses_sending" {
  count = var.create_sending_role ? 1 : 0
  name  = "${var.name_prefix}-ses-sending-policy"
  role  = aws_iam_role.ses_sending[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ses:SendEmail",
          "ses:SendRawEmail",
          "ses:SendTemplatedEmail",
          "ses:SendBulkTemplatedEmail"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "ses:FromAddress" = var.allowed_from_addresses
          }
        }
      },
      {
        Effect = "Allow"
        Action = [
          "ses:GetSendQuota",
          "ses:GetSendStatistics"
        ]
        Resource = "*"
      }
    ]
  })
}

# -------------------------------------------------------------------------------
# CLOUDWATCH ALARMS FOR SES
# -------------------------------------------------------------------------------

resource "aws_cloudwatch_metric_alarm" "bounce_rate" {
  count               = var.create_cloudwatch_alarms ? 1 : 0
  alarm_name          = "${var.name_prefix}-ses-bounce-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "Reputation.BounceRate"
  namespace           = "AWS/SES"
  period              = 300
  statistic           = "Average"
  threshold           = var.bounce_rate_threshold
  alarm_description   = "SES bounce rate exceeds threshold"
  alarm_actions       = var.alarm_actions

  dimensions = {
    # SES reputation metrics are account-level
  }

  tags = local.tags
}

resource "aws_cloudwatch_metric_alarm" "complaint_rate" {
  count               = var.create_cloudwatch_alarms ? 1 : 0
  alarm_name          = "${var.name_prefix}-ses-complaint-rate"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "Reputation.ComplaintRate"
  namespace           = "AWS/SES"
  period              = 300
  statistic           = "Average"
  threshold           = var.complaint_rate_threshold
  alarm_description   = "SES complaint rate exceeds threshold"
  alarm_actions       = var.alarm_actions

  dimensions = {
    # SES reputation metrics are account-level
  }

  tags = local.tags
}
