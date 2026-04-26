# ===========================================
# Service IRSA Module Outputs
# ===========================================

# ---------------------------------------------
# Individual Service Role ARNs
# ---------------------------------------------

output "api_gateway_role_arn" {
  description = "IAM role ARN for api-gateway"
  value       = aws_iam_role.api_gateway.arn
}

output "auth_service_role_arn" {
  description = "IAM role ARN for auth-service"
  value       = aws_iam_role.auth_service.arn
}

output "user_service_role_arn" {
  description = "IAM role ARN for user-service"
  value       = aws_iam_role.user_service.arn
}

output "ride_service_role_arn" {
  description = "IAM role ARN for ride-service"
  value       = aws_iam_role.ride_service.arn
}

output "driver_service_role_arn" {
  description = "IAM role ARN for driver-service"
  value       = aws_iam_role.driver_service.arn
}

output "payment_service_role_arn" {
  description = "IAM role ARN for payment-service"
  value       = aws_iam_role.payment_service.arn
}

output "notification_service_role_arn" {
  description = "IAM role ARN for notification-service"
  value       = aws_iam_role.notification_service.arn
}

output "matching_service_role_arn" {
  description = "IAM role ARN for matching-service"
  value       = aws_iam_role.matching_service.arn
}

output "pricing_service_role_arn" {
  description = "IAM role ARN for pricing-service"
  value       = aws_iam_role.pricing_service.arn
}

output "analytics_service_role_arn" {
  description = "IAM role ARN for analytics-service"
  value       = aws_iam_role.analytics_service.arn
}

output "billing_service_role_arn" {
  description = "IAM role ARN for billing-service"
  value       = aws_iam_role.billing_service.arn
}

output "tenant_service_role_arn" {
  description = "IAM role ARN for tenant-service"
  value       = aws_iam_role.tenant_service.arn
}

output "onboarding_service_role_arn" {
  description = "IAM role ARN for onboarding-service"
  value       = aws_iam_role.onboarding_service.arn
}

output "saas_admin_service_role_arn" {
  description = "IAM role ARN for saas-admin-service"
  value       = aws_iam_role.saas_admin_service.arn
}

output "fraud_service_role_arn" {
  description = "IAM role ARN for fraud-service"
  value       = aws_iam_role.fraud_service.arn
}

output "admin_service_role_arn" {
  description = "IAM role ARN for admin-service"
  value       = aws_iam_role.admin_service.arn
}

output "ai_service_role_arn" {
  description = "IAM role ARN for ai-service"
  value       = aws_iam_role.ai_service.arn
}

output "marketing_service_role_arn" {
  description = "IAM role ARN for marketing-service"
  value       = aws_iam_role.marketing_service.arn
}

# ---------------------------------------------
# Aggregated Map of All Role ARNs
# For Helm chart ServiceAccount annotations
# ---------------------------------------------

output "service_role_arns" {
  description = "Map of all service name -> IAM role ARN for Helm annotations"
  value = {
    api-gateway          = aws_iam_role.api_gateway.arn
    auth-service         = aws_iam_role.auth_service.arn
    user-service         = aws_iam_role.user_service.arn
    ride-service         = aws_iam_role.ride_service.arn
    driver-service       = aws_iam_role.driver_service.arn
    payment-service      = aws_iam_role.payment_service.arn
    notification-service = aws_iam_role.notification_service.arn
    matching-service     = aws_iam_role.matching_service.arn
    pricing-service      = aws_iam_role.pricing_service.arn
    analytics-service    = aws_iam_role.analytics_service.arn
    billing-service      = aws_iam_role.billing_service.arn
    tenant-service       = aws_iam_role.tenant_service.arn
    onboarding-service   = aws_iam_role.onboarding_service.arn
    saas-admin-service   = aws_iam_role.saas_admin_service.arn
    fraud-service        = aws_iam_role.fraud_service.arn
    admin-service        = aws_iam_role.admin_service.arn
    ai-service           = aws_iam_role.ai_service.arn
    marketing-service    = aws_iam_role.marketing_service.arn
  }
}

# ---------------------------------------------
# ServiceAccount annotation helper
# Returns the annotation map for each service
# ---------------------------------------------

output "service_account_annotations" {
  description = "Map of service name -> K8s ServiceAccount annotation for IRSA"
  value = {
    for svc, arn in {
      api-gateway          = aws_iam_role.api_gateway.arn
      auth-service         = aws_iam_role.auth_service.arn
      user-service         = aws_iam_role.user_service.arn
      ride-service         = aws_iam_role.ride_service.arn
      driver-service       = aws_iam_role.driver_service.arn
      payment-service      = aws_iam_role.payment_service.arn
      notification-service = aws_iam_role.notification_service.arn
      matching-service     = aws_iam_role.matching_service.arn
      pricing-service      = aws_iam_role.pricing_service.arn
      analytics-service    = aws_iam_role.analytics_service.arn
      billing-service      = aws_iam_role.billing_service.arn
      tenant-service       = aws_iam_role.tenant_service.arn
      onboarding-service   = aws_iam_role.onboarding_service.arn
      saas-admin-service   = aws_iam_role.saas_admin_service.arn
      fraud-service        = aws_iam_role.fraud_service.arn
      admin-service        = aws_iam_role.admin_service.arn
      ai-service           = aws_iam_role.ai_service.arn
      marketing-service    = aws_iam_role.marketing_service.arn
    } : svc => {
      "eks.amazonaws.com/role-arn" = arn
    }
  }
}
