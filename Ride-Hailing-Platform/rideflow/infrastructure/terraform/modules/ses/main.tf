# ===========================================
# RideFlow SES Module
# AWS Simple Email Service - Domain Identity, Templates, DKIM/SPF/DMARC
# ===========================================

locals {
  default_tags = merge(var.tags, {
    Module      = "ses"
    Environment = var.environment
    ManagedBy   = "terraform"
  })
}

# ===========================================
# SES DOMAIN IDENTITY
# ===========================================

resource "aws_ses_domain_identity" "main" {
  domain = var.domain_name
}

resource "aws_ses_domain_identity_verification" "main" {
  count  = var.enable_domain_verification ? 1 : 0
  domain = aws_ses_domain_identity.main.id

  depends_on = [aws_route53_record.ses_verification]
}

# ===========================================
# DKIM CONFIGURATION
# ===========================================

resource "aws_ses_domain_dkim" "main" {
  domain = aws_ses_domain_identity.main.domain
}

# ===========================================
# ROUTE 53 DNS RECORDS (if using Route 53)
# ===========================================

# SES Domain Verification Record
resource "aws_route53_record" "ses_verification" {
  count   = var.route53_zone_id != "" ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "_amazonses.${var.domain_name}"
  type    = "TXT"
  ttl     = 600
  records = [aws_ses_domain_identity.main.verification_token]
}

# DKIM Records
resource "aws_route53_record" "ses_dkim" {
  count   = var.route53_zone_id != "" ? 3 : 0
  zone_id = var.route53_zone_id
  name    = "${aws_ses_domain_dkim.main.dkim_tokens[count.index]}._domainkey.${var.domain_name}"
  type    = "CNAME"
  ttl     = 600
  records = ["${aws_ses_domain_dkim.main.dkim_tokens[count.index]}.dkim.amazonses.com"]
}

# SPF Record (combined with existing if needed)
resource "aws_route53_record" "ses_spf" {
  count   = var.route53_zone_id != "" && var.create_spf_record ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.domain_name
  type    = "TXT"
  ttl     = 600
  records = ["v=spf1 include:amazonses.com ${var.additional_spf_includes} ~all"]
}

# DMARC Record
resource "aws_route53_record" "ses_dmarc" {
  count   = var.route53_zone_id != "" && var.create_dmarc_record ? 1 : 0
  zone_id = var.route53_zone_id
  name    = "_dmarc.${var.domain_name}"
  type    = "TXT"
  ttl     = 600
  records = ["v=DMARC1; p=${var.dmarc_policy}; rua=mailto:${var.dmarc_report_email}; ruf=mailto:${var.dmarc_report_email}; pct=100"]
}

# MX Record for receiving emails (optional)
resource "aws_route53_record" "ses_mx" {
  count   = var.route53_zone_id != "" && var.enable_email_receiving ? 1 : 0
  zone_id = var.route53_zone_id
  name    = var.domain_name
  type    = "MX"
  ttl     = 600
  records = ["10 inbound-smtp.${data.aws_region.current.name}.amazonaws.com"]
}

# ===========================================
# SES CONFIGURATION SET
# ===========================================

resource "aws_ses_configuration_set" "main" {
  name                       = "${var.resource_prefix}-config"
  reputation_metrics_enabled = true
  sending_enabled            = true

  delivery_options {
    tls_policy = "REQUIRE"
  }

  tracking_options {
    custom_redirect_domain = var.custom_tracking_domain != "" ? var.custom_tracking_domain : null
  }
}

# CloudWatch Event Destination for tracking
resource "aws_ses_event_destination" "cloudwatch" {
  name                   = "${var.resource_prefix}-cloudwatch"
  configuration_set_name = aws_ses_configuration_set.main.name
  enabled                = true
  matching_types         = ["send", "reject", "bounce", "complaint", "delivery", "open", "click", "renderingFailure"]

  cloudwatch_destination {
    default_value  = "default"
    dimension_name = "ses:source-ip"
    value_source   = "messageTag"
  }
}

# SNS Event Destination for bounce/complaint handling
resource "aws_ses_event_destination" "sns" {
  count                  = var.notification_sns_topic_arn != "" ? 1 : 0
  name                   = "${var.resource_prefix}-sns"
  configuration_set_name = aws_ses_configuration_set.main.name
  enabled                = true
  matching_types         = ["bounce", "complaint"]

  sns_destination {
    topic_arn = var.notification_sns_topic_arn
  }
}

# ===========================================
# EMAIL TEMPLATES
# ===========================================

resource "aws_ses_template" "ride_confirmation" {
  name    = "${var.resource_prefix}-ride-confirmation"
  subject = "Your RideFlow Ride Confirmation - {{ride_id}}"
  html    = <<-EOF
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ride Confirmation</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 20px; background-color: #f4f4f4;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <div style="background-color: #4A90D9; padding: 20px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0;">RideFlow</h1>
    </div>
    <div style="padding: 30px;">
      <h2 style="color: #333333;">Ride Confirmed!</h2>
      <p style="color: #666666;">Hi {{customer_name}},</p>
      <p style="color: #666666;">Your ride has been confirmed. Here are the details:</p>
      <div style="background-color: #f9f9f9; padding: 15px; border-radius: 4px; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Ride ID:</strong> {{ride_id}}</p>
        <p style="margin: 5px 0;"><strong>Pickup:</strong> {{pickup_address}}</p>
        <p style="margin: 5px 0;"><strong>Dropoff:</strong> {{dropoff_address}}</p>
        <p style="margin: 5px 0;"><strong>Driver:</strong> {{driver_name}}</p>
        <p style="margin: 5px 0;"><strong>Vehicle:</strong> {{vehicle_info}}</p>
        <p style="margin: 5px 0;"><strong>Estimated Arrival:</strong> {{eta}}</p>
      </div>
      <p style="color: #666666;">Thank you for choosing RideFlow!</p>
    </div>
    <div style="background-color: #f4f4f4; padding: 15px; text-align: center; color: #999999; font-size: 12px;">
      <p>&copy; {{year}} RideFlow. All rights reserved.</p>
    </div>
  </div>
</body>
</html>
EOF
  text    = <<-EOF
Ride Confirmed!

Hi {{customer_name}},

Your ride has been confirmed. Here are the details:

Ride ID: {{ride_id}}
Pickup: {{pickup_address}}
Dropoff: {{dropoff_address}}
Driver: {{driver_name}}
Vehicle: {{vehicle_info}}
Estimated Arrival: {{eta}}

Thank you for choosing RideFlow!
EOF
}

resource "aws_ses_template" "ride_receipt" {
  name    = "${var.resource_prefix}-ride-receipt"
  subject = "Your RideFlow Receipt - {{ride_id}}"
  html    = <<-EOF
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Ride Receipt</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 20px; background-color: #f4f4f4;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <div style="background-color: #4A90D9; padding: 20px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0;">RideFlow</h1>
    </div>
    <div style="padding: 30px;">
      <h2 style="color: #333333;">Ride Receipt</h2>
      <p style="color: #666666;">Hi {{customer_name}},</p>
      <p style="color: #666666;">Thank you for your ride! Here's your receipt:</p>
      <div style="background-color: #f9f9f9; padding: 15px; border-radius: 4px; margin: 20px 0;">
        <p style="margin: 5px 0;"><strong>Ride ID:</strong> {{ride_id}}</p>
        <p style="margin: 5px 0;"><strong>Date:</strong> {{ride_date}}</p>
        <p style="margin: 5px 0;"><strong>Pickup:</strong> {{pickup_address}}</p>
        <p style="margin: 5px 0;"><strong>Dropoff:</strong> {{dropoff_address}}</p>
        <p style="margin: 5px 0;"><strong>Distance:</strong> {{distance}}</p>
        <p style="margin: 5px 0;"><strong>Duration:</strong> {{duration}}</p>
        <hr style="border: none; border-top: 1px solid #ddd; margin: 15px 0;">
        <p style="margin: 5px 0;"><strong>Base Fare:</strong> {{base_fare}}</p>
        <p style="margin: 5px 0;"><strong>Distance Charge:</strong> {{distance_charge}}</p>
        <p style="margin: 5px 0;"><strong>Time Charge:</strong> {{time_charge}}</p>
        <p style="margin: 5px 0;"><strong>Booking Fee:</strong> {{booking_fee}}</p>
        <hr style="border: none; border-top: 1px solid #ddd; margin: 15px 0;">
        <p style="margin: 5px 0; font-size: 18px;"><strong>Total:</strong> {{total_amount}}</p>
        <p style="margin: 5px 0;"><strong>Payment Method:</strong> {{payment_method}}</p>
      </div>
      <p style="color: #666666;">We hope you enjoyed your ride!</p>
    </div>
    <div style="background-color: #f4f4f4; padding: 15px; text-align: center; color: #999999; font-size: 12px;">
      <p>&copy; {{year}} RideFlow. All rights reserved.</p>
    </div>
  </div>
</body>
</html>
EOF
  text    = <<-EOF
Ride Receipt

Hi {{customer_name}},

Thank you for your ride! Here's your receipt:

Ride ID: {{ride_id}}
Date: {{ride_date}}
Pickup: {{pickup_address}}
Dropoff: {{dropoff_address}}
Distance: {{distance}}
Duration: {{duration}}

Base Fare: {{base_fare}}
Distance Charge: {{distance_charge}}
Time Charge: {{time_charge}}
Booking Fee: {{booking_fee}}
---
Total: {{total_amount}}
Payment Method: {{payment_method}}

We hope you enjoyed your ride!
EOF
}

resource "aws_ses_template" "password_reset" {
  name    = "${var.resource_prefix}-password-reset"
  subject = "Reset Your RideFlow Password"
  html    = <<-EOF
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Password Reset</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 20px; background-color: #f4f4f4;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <div style="background-color: #4A90D9; padding: 20px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0;">RideFlow</h1>
    </div>
    <div style="padding: 30px;">
      <h2 style="color: #333333;">Password Reset Request</h2>
      <p style="color: #666666;">Hi {{user_name}},</p>
      <p style="color: #666666;">We received a request to reset your password. Click the button below to reset it:</p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="{{reset_link}}" style="background-color: #4A90D9; color: #ffffff; padding: 12px 30px; text-decoration: none; border-radius: 4px; display: inline-block;">Reset Password</a>
      </div>
      <p style="color: #666666;">This link will expire in {{expiry_time}}.</p>
      <p style="color: #666666;">If you didn't request this, you can safely ignore this email.</p>
    </div>
    <div style="background-color: #f4f4f4; padding: 15px; text-align: center; color: #999999; font-size: 12px;">
      <p>&copy; {{year}} RideFlow. All rights reserved.</p>
    </div>
  </div>
</body>
</html>
EOF
  text    = <<-EOF
Password Reset Request

Hi {{user_name}},

We received a request to reset your password. Use the link below to reset it:

{{reset_link}}

This link will expire in {{expiry_time}}.

If you didn't request this, you can safely ignore this email.
EOF
}

resource "aws_ses_template" "welcome" {
  name    = "${var.resource_prefix}-welcome"
  subject = "Welcome to RideFlow!"
  html    = <<-EOF
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Welcome to RideFlow</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 20px; background-color: #f4f4f4;">
  <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
    <div style="background-color: #4A90D9; padding: 20px; text-align: center;">
      <h1 style="color: #ffffff; margin: 0;">RideFlow</h1>
    </div>
    <div style="padding: 30px;">
      <h2 style="color: #333333;">Welcome Aboard!</h2>
      <p style="color: #666666;">Hi {{user_name}},</p>
      <p style="color: #666666;">Thank you for joining RideFlow! We're excited to have you.</p>
      <p style="color: #666666;">With RideFlow, you can:</p>
      <ul style="color: #666666;">
        <li>Book rides instantly</li>
        <li>Track your driver in real-time</li>
        <li>Pay securely with multiple options</li>
        <li>Earn rewards on every ride</li>
      </ul>
      <div style="text-align: center; margin: 30px 0;">
        <a href="{{app_link}}" style="background-color: #4A90D9; color: #ffffff; padding: 12px 30px; text-decoration: none; border-radius: 4px; display: inline-block;">Get Started</a>
      </div>
      <p style="color: #666666;">Happy riding!</p>
    </div>
    <div style="background-color: #f4f4f4; padding: 15px; text-align: center; color: #999999; font-size: 12px;">
      <p>&copy; {{year}} RideFlow. All rights reserved.</p>
    </div>
  </div>
</body>
</html>
EOF
  text    = <<-EOF
Welcome Aboard!

Hi {{user_name}},

Thank you for joining RideFlow! We're excited to have you.

With RideFlow, you can:
- Book rides instantly
- Track your driver in real-time
- Pay securely with multiple options
- Earn rewards on every ride

Get started: {{app_link}}

Happy riding!
EOF
}

# ===========================================
# EMAIL RECEIVING (optional)
# ===========================================

resource "aws_ses_receipt_rule_set" "main" {
  count        = var.enable_email_receiving ? 1 : 0
  rule_set_name = "${var.resource_prefix}-receipt-rules"
}

resource "aws_ses_active_receipt_rule_set" "main" {
  count        = var.enable_email_receiving ? 1 : 0
  rule_set_name = aws_ses_receipt_rule_set.main[0].rule_set_name
}

resource "aws_ses_receipt_rule" "store_in_s3" {
  count         = var.enable_email_receiving && var.incoming_email_bucket != "" ? 1 : 0
  name          = "${var.resource_prefix}-store-emails"
  rule_set_name = aws_ses_receipt_rule_set.main[0].rule_set_name
  recipients    = var.incoming_email_recipients
  enabled       = true
  scan_enabled  = true

  s3_action {
    bucket_name       = var.incoming_email_bucket
    object_key_prefix = "incoming-emails/"
    position          = 1
  }
}

# ===========================================
# IAM POLICY FOR SENDING EMAILS
# ===========================================

resource "aws_iam_policy" "ses_send" {
  name        = "${var.resource_prefix}-ses-send"
  description = "Policy to allow sending emails via SES"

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
            "ses:FromAddress" = var.allowed_sender_emails
          }
        }
      }
    ]
  })

  tags = local.default_tags
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_region" "current" {}
