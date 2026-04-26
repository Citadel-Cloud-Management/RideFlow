# ===========================================
# RideFlow SNS Module Outputs
# ===========================================

# ===========================================
# TOPIC ARNS
# ===========================================

output "ride_events_topic_arn" {
  description = "ARN of the ride events SNS topic"
  value       = aws_sns_topic.ride_events.arn
}

output "driver_events_topic_arn" {
  description = "ARN of the driver events SNS topic"
  value       = aws_sns_topic.driver_events.arn
}

output "payment_events_topic_arn" {
  description = "ARN of the payment events SNS topic"
  value       = aws_sns_topic.payment_events.arn
}

output "notifications_topic_arn" {
  description = "ARN of the user notifications SNS topic"
  value       = aws_sns_topic.notifications.arn
}

output "alerts_topic_arn" {
  description = "ARN of the system alerts SNS topic"
  value       = aws_sns_topic.alerts.arn
}

output "dead_letter_topic_arn" {
  description = "ARN of the dead letter queue alerts SNS topic"
  value       = aws_sns_topic.dead_letter.arn
}

# ===========================================
# TOPIC NAMES
# ===========================================

output "ride_events_topic_name" {
  description = "Name of the ride events SNS topic"
  value       = aws_sns_topic.ride_events.name
}

output "driver_events_topic_name" {
  description = "Name of the driver events SNS topic"
  value       = aws_sns_topic.driver_events.name
}

output "payment_events_topic_name" {
  description = "Name of the payment events SNS topic"
  value       = aws_sns_topic.payment_events.name
}

output "notifications_topic_name" {
  description = "Name of the user notifications SNS topic"
  value       = aws_sns_topic.notifications.name
}

output "alerts_topic_name" {
  description = "Name of the system alerts SNS topic"
  value       = aws_sns_topic.alerts.name
}

# ===========================================
# PLATFORM APPLICATION ARNS
# ===========================================

output "ios_platform_application_arn" {
  description = "ARN of the iOS push notification platform application"
  value       = try(aws_sns_platform_application.ios[0].arn, "")
}

output "android_platform_application_arn" {
  description = "ARN of the Android push notification platform application"
  value       = try(aws_sns_platform_application.android[0].arn, "")
}

# ===========================================
# ALL TOPICS MAP
# ===========================================

output "topics" {
  description = "Map of all SNS topic ARNs"
  value = {
    ride_events    = aws_sns_topic.ride_events.arn
    driver_events  = aws_sns_topic.driver_events.arn
    payment_events = aws_sns_topic.payment_events.arn
    notifications  = aws_sns_topic.notifications.arn
    alerts         = aws_sns_topic.alerts.arn
    dead_letter    = aws_sns_topic.dead_letter.arn
  }
}
