# ===========================================
# RideFlow SES Module Outputs
# ===========================================

# ===========================================
# DOMAIN IDENTITY
# ===========================================

output "domain_identity_arn" {
  description = "ARN of the SES domain identity"
  value       = aws_ses_domain_identity.main.arn
}

output "domain_identity_verification_token" {
  description = "Verification token for the domain identity"
  value       = aws_ses_domain_identity.main.verification_token
}

# ===========================================
# DKIM
# ===========================================

output "dkim_tokens" {
  description = "DKIM tokens for DNS configuration"
  value       = aws_ses_domain_dkim.main.dkim_tokens
}

# ===========================================
# CONFIGURATION SET
# ===========================================

output "configuration_set_name" {
  description = "Name of the SES configuration set"
  value       = aws_ses_configuration_set.main.name
}

output "configuration_set_arn" {
  description = "ARN of the SES configuration set"
  value       = aws_ses_configuration_set.main.arn
}

# ===========================================
# EMAIL TEMPLATES
# ===========================================

output "template_ride_confirmation" {
  description = "Name of the ride confirmation email template"
  value       = aws_ses_template.ride_confirmation.name
}

output "template_ride_receipt" {
  description = "Name of the ride receipt email template"
  value       = aws_ses_template.ride_receipt.name
}

output "template_password_reset" {
  description = "Name of the password reset email template"
  value       = aws_ses_template.password_reset.name
}

output "template_welcome" {
  description = "Name of the welcome email template"
  value       = aws_ses_template.welcome.name
}

output "templates" {
  description = "Map of all email template names"
  value = {
    ride_confirmation = aws_ses_template.ride_confirmation.name
    ride_receipt      = aws_ses_template.ride_receipt.name
    password_reset    = aws_ses_template.password_reset.name
    welcome           = aws_ses_template.welcome.name
  }
}

# ===========================================
# IAM
# ===========================================

output "ses_send_policy_arn" {
  description = "ARN of the IAM policy for sending emails"
  value       = aws_iam_policy.ses_send.arn
}

# ===========================================
# DNS RECORDS (for manual configuration)
# ===========================================

output "dns_verification_record" {
  description = "DNS TXT record for domain verification"
  value = {
    name  = "_amazonses.${var.domain_name}"
    type  = "TXT"
    value = aws_ses_domain_identity.main.verification_token
  }
}

output "dns_dkim_records" {
  description = "DNS CNAME records for DKIM"
  value = [
    for token in aws_ses_domain_dkim.main.dkim_tokens : {
      name  = "${token}._domainkey.${var.domain_name}"
      type  = "CNAME"
      value = "${token}.dkim.amazonses.com"
    }
  ]
}

output "dns_spf_record" {
  description = "Recommended SPF DNS record"
  value = {
    name  = var.domain_name
    type  = "TXT"
    value = "v=spf1 include:amazonses.com ${var.additional_spf_includes} ~all"
  }
}

output "dns_dmarc_record" {
  description = "Recommended DMARC DNS record"
  value = {
    name  = "_dmarc.${var.domain_name}"
    type  = "TXT"
    value = "v=DMARC1; p=${var.dmarc_policy}; rua=mailto:${var.dmarc_report_email}; ruf=mailto:${var.dmarc_report_email}; pct=100"
  }
}
