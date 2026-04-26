# ===============================================================================
# SES EMAIL MODULE - Outputs
# ===============================================================================

# -------------------------------------------------------------------------------
# DOMAIN IDENTITY
# -------------------------------------------------------------------------------

output "domain_identity_arn" {
  description = "ARN of the SES domain identity"
  value       = aws_ses_domain_identity.main.arn
}

output "domain_identity_verification_token" {
  description = "Verification token for the SES domain identity"
  value       = aws_ses_domain_identity.main.verification_token
}

output "domain_identity_verified" {
  description = "Whether the domain identity is verified"
  value       = var.enable_verification ? try(aws_ses_domain_identity_verification.main[0].id, null) != null : false
}

# -------------------------------------------------------------------------------
# DKIM
# -------------------------------------------------------------------------------

output "dkim_tokens" {
  description = "DKIM tokens for DNS configuration"
  value       = aws_ses_domain_dkim.main.dkim_tokens
}

output "dkim_cname_records" {
  description = "DKIM CNAME records for DNS configuration"
  value = [
    for token in aws_ses_domain_dkim.main.dkim_tokens : {
      name  = "${token}._domainkey.${var.domain_name}"
      value = "${token}.dkim.amazonses.com"
    }
  ]
}

# -------------------------------------------------------------------------------
# MAIL FROM
# -------------------------------------------------------------------------------

output "mail_from_domain" {
  description = "MAIL FROM domain"
  value       = var.enable_mail_from ? "${var.mail_from_subdomain}.${var.domain_name}" : null
}

# -------------------------------------------------------------------------------
# CONFIGURATION SET
# -------------------------------------------------------------------------------

output "configuration_set_name" {
  description = "Name of the SES configuration set"
  value       = aws_ses_configuration_set.main.name
}

output "configuration_set_arn" {
  description = "ARN of the SES configuration set"
  value       = aws_ses_configuration_set.main.arn
}

# -------------------------------------------------------------------------------
# EVENT DESTINATIONS
# -------------------------------------------------------------------------------

output "sns_event_destination_names" {
  description = "Names of SNS event destinations"
  value       = [for k, v in aws_ses_event_destination.sns : k]
}

output "cloudwatch_event_destination_names" {
  description = "Names of CloudWatch event destinations"
  value       = [for k, v in aws_ses_event_destination.cloudwatch : k]
}

output "kinesis_event_destination_names" {
  description = "Names of Kinesis Firehose event destinations"
  value       = [for k, v in aws_ses_event_destination.kinesis : k]
}

# -------------------------------------------------------------------------------
# RECEIPT RULES
# -------------------------------------------------------------------------------

output "receipt_rule_set_name" {
  description = "Name of the receipt rule set"
  value       = var.enable_receiving ? aws_ses_receipt_rule_set.main[0].rule_set_name : null
}

output "receipt_rule_names" {
  description = "Names of receipt rules"
  value       = [for k, v in aws_ses_receipt_rule.rules : k]
}

# -------------------------------------------------------------------------------
# EMAIL TEMPLATES
# -------------------------------------------------------------------------------

output "email_template_names" {
  description = "Names of email templates"
  value       = [for k, v in aws_ses_template.templates : v.name]
}

output "email_template_arns" {
  description = "ARNs of email templates"
  value       = [for k, v in aws_ses_template.templates : v.arn]
}

# -------------------------------------------------------------------------------
# IAM
# -------------------------------------------------------------------------------

output "sending_role_arn" {
  description = "ARN of the SES sending IAM role"
  value       = var.create_sending_role ? aws_iam_role.ses_sending[0].arn : null
}

output "sending_role_name" {
  description = "Name of the SES sending IAM role"
  value       = var.create_sending_role ? aws_iam_role.ses_sending[0].name : null
}

# -------------------------------------------------------------------------------
# VERIFIED EMAILS
# -------------------------------------------------------------------------------

output "verified_email_identities" {
  description = "List of verified email identities"
  value       = [for k, v in aws_ses_email_identity.emails : v.email]
}

# -------------------------------------------------------------------------------
# DNS RECORDS (for manual creation if not using Route53)
# -------------------------------------------------------------------------------

output "required_dns_records" {
  description = "DNS records required for SES configuration"
  value = {
    verification = {
      name  = "_amazonses.${var.domain_name}"
      type  = "TXT"
      value = aws_ses_domain_identity.main.verification_token
    }
    dkim = [
      for token in aws_ses_domain_dkim.main.dkim_tokens : {
        name  = "${token}._domainkey.${var.domain_name}"
        type  = "CNAME"
        value = "${token}.dkim.amazonses.com"
      }
    ]
    mail_from_mx = var.enable_mail_from ? {
      name  = "${var.mail_from_subdomain}.${var.domain_name}"
      type  = "MX"
      value = "10 feedback-smtp.${data.aws_region.current.name}.amazonses.com"
    } : null
    mail_from_spf = var.enable_mail_from ? {
      name  = "${var.mail_from_subdomain}.${var.domain_name}"
      type  = "TXT"
      value = "v=spf1 include:amazonses.com ~all"
    } : null
    spf = var.enable_spf ? {
      name  = var.domain_name
      type  = "TXT"
      value = var.spf_record
    } : null
    dmarc = var.enable_dmarc ? {
      name  = "_dmarc.${var.domain_name}"
      type  = "TXT"
      value = var.dmarc_record
    } : null
  }
}

# -------------------------------------------------------------------------------
# SMTP SETTINGS
# -------------------------------------------------------------------------------

output "smtp_endpoint" {
  description = "SMTP endpoint for sending emails"
  value       = "email-smtp.${data.aws_region.current.name}.amazonaws.com"
}

output "smtp_port_tls" {
  description = "SMTP port for TLS"
  value       = 587
}

output "smtp_port_ssl" {
  description = "SMTP port for SSL"
  value       = 465
}

# -------------------------------------------------------------------------------
# CLOUDWATCH ALARMS
# -------------------------------------------------------------------------------

output "bounce_rate_alarm_arn" {
  description = "ARN of the bounce rate CloudWatch alarm"
  value       = var.create_cloudwatch_alarms ? aws_cloudwatch_metric_alarm.bounce_rate[0].arn : null
}

output "complaint_rate_alarm_arn" {
  description = "ARN of the complaint rate CloudWatch alarm"
  value       = var.create_cloudwatch_alarms ? aws_cloudwatch_metric_alarm.complaint_rate[0].arn : null
}
