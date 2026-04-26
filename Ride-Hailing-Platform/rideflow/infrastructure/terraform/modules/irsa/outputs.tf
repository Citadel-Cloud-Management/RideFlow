# ===========================================
# RideFlow IRSA Module Outputs
# ===========================================

output "user_service_role_arn" {
  description = "ARN of the user-service IAM role"
  value       = aws_iam_role.user_service.arn
}

output "driver_service_role_arn" {
  description = "ARN of the driver-service IAM role"
  value       = aws_iam_role.driver_service.arn
}

output "matching_service_role_arn" {
  description = "ARN of the matching-service IAM role"
  value       = aws_iam_role.matching_service.arn
}

output "payment_service_role_arn" {
  description = "ARN of the payment-service IAM role"
  value       = aws_iam_role.payment_service.arn
}

output "notification_service_role_arn" {
  description = "ARN of the notification-service IAM role"
  value       = aws_iam_role.notification_service.arn
}

output "pricing_service_role_arn" {
  description = "ARN of the pricing-service IAM role"
  value       = aws_iam_role.pricing_service.arn
}

output "safety_service_role_arn" {
  description = "ARN of the safety-service IAM role"
  value       = aws_iam_role.safety_service.arn
}

output "analytics_service_role_arn" {
  description = "ARN of the analytics-service IAM role"
  value       = aws_iam_role.analytics_service.arn
}

output "ai_service_role_arn" {
  description = "ARN of the ai-service IAM role"
  value       = aws_iam_role.ai_service.arn
}

output "admin_service_role_arn" {
  description = "ARN of the admin-service IAM role"
  value       = aws_iam_role.admin_service.arn
}

# Map of all service role ARNs for easy reference
output "service_role_arns" {
  description = "Map of all service role ARNs"
  value = {
    user_service         = aws_iam_role.user_service.arn
    driver_service       = aws_iam_role.driver_service.arn
    matching_service     = aws_iam_role.matching_service.arn
    payment_service      = aws_iam_role.payment_service.arn
    notification_service = aws_iam_role.notification_service.arn
    pricing_service      = aws_iam_role.pricing_service.arn
    safety_service       = aws_iam_role.safety_service.arn
    analytics_service    = aws_iam_role.analytics_service.arn
    ai_service           = aws_iam_role.ai_service.arn
    admin_service        = aws_iam_role.admin_service.arn
  }
}
