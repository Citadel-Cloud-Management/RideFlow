# ===========================================
# RideFlow SQS Module Outputs
# ===========================================

# ===========================================
# RIDE REQUESTS QUEUE
# ===========================================

output "ride_requests_queue_url" {
  description = "URL of the ride requests queue"
  value       = aws_sqs_queue.ride_requests.url
}

output "ride_requests_queue_arn" {
  description = "ARN of the ride requests queue"
  value       = aws_sqs_queue.ride_requests.arn
}

output "ride_requests_queue_name" {
  description = "Name of the ride requests queue"
  value       = aws_sqs_queue.ride_requests.name
}

output "ride_requests_dlq_url" {
  description = "URL of the ride requests DLQ"
  value       = aws_sqs_queue.ride_requests_dlq.url
}

output "ride_requests_dlq_arn" {
  description = "ARN of the ride requests DLQ"
  value       = aws_sqs_queue.ride_requests_dlq.arn
}

# ===========================================
# NOTIFICATIONS QUEUE
# ===========================================

output "notifications_queue_url" {
  description = "URL of the notifications queue"
  value       = aws_sqs_queue.notifications.url
}

output "notifications_queue_arn" {
  description = "ARN of the notifications queue"
  value       = aws_sqs_queue.notifications.arn
}

output "notifications_queue_name" {
  description = "Name of the notifications queue"
  value       = aws_sqs_queue.notifications.name
}

output "notifications_dlq_url" {
  description = "URL of the notifications DLQ"
  value       = aws_sqs_queue.notifications_dlq.url
}

output "notifications_dlq_arn" {
  description = "ARN of the notifications DLQ"
  value       = aws_sqs_queue.notifications_dlq.arn
}

# ===========================================
# PAYMENTS QUEUE
# ===========================================

output "payments_queue_url" {
  description = "URL of the payments queue"
  value       = aws_sqs_queue.payments.url
}

output "payments_queue_arn" {
  description = "ARN of the payments queue"
  value       = aws_sqs_queue.payments.arn
}

output "payments_queue_name" {
  description = "Name of the payments queue"
  value       = aws_sqs_queue.payments.name
}

output "payments_dlq_url" {
  description = "URL of the payments DLQ"
  value       = aws_sqs_queue.payments_dlq.url
}

output "payments_dlq_arn" {
  description = "ARN of the payments DLQ"
  value       = aws_sqs_queue.payments_dlq.arn
}

# ===========================================
# DRIVER MATCHING QUEUE (FIFO)
# ===========================================

output "driver_matching_queue_url" {
  description = "URL of the driver matching FIFO queue"
  value       = aws_sqs_queue.driver_matching.url
}

output "driver_matching_queue_arn" {
  description = "ARN of the driver matching FIFO queue"
  value       = aws_sqs_queue.driver_matching.arn
}

output "driver_matching_queue_name" {
  description = "Name of the driver matching FIFO queue"
  value       = aws_sqs_queue.driver_matching.name
}

output "driver_matching_dlq_url" {
  description = "URL of the driver matching DLQ"
  value       = aws_sqs_queue.driver_matching_dlq.url
}

output "driver_matching_dlq_arn" {
  description = "ARN of the driver matching DLQ"
  value       = aws_sqs_queue.driver_matching_dlq.arn
}

# ===========================================
# ANALYTICS QUEUE
# ===========================================

output "analytics_queue_url" {
  description = "URL of the analytics queue"
  value       = aws_sqs_queue.analytics.url
}

output "analytics_queue_arn" {
  description = "ARN of the analytics queue"
  value       = aws_sqs_queue.analytics.arn
}

output "analytics_queue_name" {
  description = "Name of the analytics queue"
  value       = aws_sqs_queue.analytics.name
}

output "analytics_dlq_url" {
  description = "URL of the analytics DLQ"
  value       = aws_sqs_queue.analytics_dlq.url
}

output "analytics_dlq_arn" {
  description = "ARN of the analytics DLQ"
  value       = aws_sqs_queue.analytics_dlq.arn
}

# ===========================================
# ALL QUEUES MAP
# ===========================================

output "queues" {
  description = "Map of all queue URLs"
  value = {
    ride_requests   = aws_sqs_queue.ride_requests.url
    notifications   = aws_sqs_queue.notifications.url
    payments        = aws_sqs_queue.payments.url
    driver_matching = aws_sqs_queue.driver_matching.url
    analytics       = aws_sqs_queue.analytics.url
  }
}

output "queue_arns" {
  description = "Map of all queue ARNs"
  value = {
    ride_requests   = aws_sqs_queue.ride_requests.arn
    notifications   = aws_sqs_queue.notifications.arn
    payments        = aws_sqs_queue.payments.arn
    driver_matching = aws_sqs_queue.driver_matching.arn
    analytics       = aws_sqs_queue.analytics.arn
  }
}

output "dlq_arns" {
  description = "Map of all DLQ ARNs"
  value = {
    ride_requests   = aws_sqs_queue.ride_requests_dlq.arn
    notifications   = aws_sqs_queue.notifications_dlq.arn
    payments        = aws_sqs_queue.payments_dlq.arn
    driver_matching = aws_sqs_queue.driver_matching_dlq.arn
    analytics       = aws_sqs_queue.analytics_dlq.arn
  }
}
