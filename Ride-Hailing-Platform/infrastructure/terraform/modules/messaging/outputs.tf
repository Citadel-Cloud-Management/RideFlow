# ===========================================
# Messaging Module Outputs (AWS SQS, SNS, Kinesis)
# ===========================================

# SQS Outputs
output "sqs_ride_requests_url" {
  description = "SQS ride requests queue URL"
  value       = aws_sqs_queue.ride_requests.url
}

output "sqs_ride_requests_arn" {
  description = "SQS ride requests queue ARN"
  value       = aws_sqs_queue.ride_requests.arn
}

output "sqs_notifications_url" {
  description = "SQS notifications queue URL"
  value       = aws_sqs_queue.notifications.url
}

output "sqs_notifications_arn" {
  description = "SQS notifications queue ARN"
  value       = aws_sqs_queue.notifications.arn
}

output "sqs_payments_url" {
  description = "SQS payments queue URL"
  value       = aws_sqs_queue.payments.url
}

output "sqs_payments_arn" {
  description = "SQS payments queue ARN"
  value       = aws_sqs_queue.payments.arn
}

# SNS Outputs
output "sns_ride_events_arn" {
  description = "SNS ride events topic ARN"
  value       = aws_sns_topic.ride_events.arn
}

output "sns_driver_events_arn" {
  description = "SNS driver events topic ARN"
  value       = aws_sns_topic.driver_events.arn
}

output "sns_payment_events_arn" {
  description = "SNS payment events topic ARN"
  value       = aws_sns_topic.payment_events.arn
}

# Kinesis Outputs
output "kinesis_location_tracking_arn" {
  description = "Kinesis location tracking stream ARN"
  value       = aws_kinesis_stream.location_tracking.arn
}

output "kinesis_location_tracking_name" {
  description = "Kinesis location tracking stream name"
  value       = aws_kinesis_stream.location_tracking.name
}

output "kinesis_analytics_events_arn" {
  description = "Kinesis analytics events stream ARN"
  value       = aws_kinesis_stream.analytics_events.arn
}

output "kinesis_analytics_events_name" {
  description = "Kinesis analytics events stream name"
  value       = aws_kinesis_stream.analytics_events.name
}

# EventBridge Outputs
output "eventbridge_bus_arn" {
  description = "EventBridge event bus ARN"
  value       = aws_cloudwatch_event_bus.main.arn
}

output "eventbridge_bus_name" {
  description = "EventBridge event bus name"
  value       = aws_cloudwatch_event_bus.main.name
}
