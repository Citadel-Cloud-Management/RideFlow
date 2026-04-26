# ===========================================
# RideFlow Secrets Manager Module Outputs
# ===========================================

# ===========================================
# KMS KEY
# ===========================================

output "kms_key_arn" {
  description = "ARN of the KMS key used for secrets encryption"
  value       = var.create_kms_key ? aws_kms_key.secrets[0].arn : var.kms_key_arn
}

output "kms_key_id" {
  description = "ID of the KMS key used for secrets encryption"
  value       = var.create_kms_key ? aws_kms_key.secrets[0].key_id : ""
}

# ===========================================
# SECRET ARNS
# ===========================================

output "app_secrets_arn" {
  description = "ARN of the application secrets"
  value       = aws_secretsmanager_secret.app_secrets.arn
}

output "app_secrets_name" {
  description = "Name of the application secrets"
  value       = aws_secretsmanager_secret.app_secrets.name
}

output "database_secret_arn" {
  description = "ARN of the database credentials secret"
  value       = aws_secretsmanager_secret.database.arn
}

output "database_secret_name" {
  description = "Name of the database credentials secret"
  value       = aws_secretsmanager_secret.database.name
}

output "redis_secret_arn" {
  description = "ARN of the Redis credentials secret"
  value       = aws_secretsmanager_secret.redis.arn
}

output "redis_secret_name" {
  description = "Name of the Redis credentials secret"
  value       = aws_secretsmanager_secret.redis.name
}

output "payment_gateway_secret_arn" {
  description = "ARN of the payment gateway credentials secret"
  value       = aws_secretsmanager_secret.payment_gateway.arn
}

output "payment_gateway_secret_name" {
  description = "Name of the payment gateway credentials secret"
  value       = aws_secretsmanager_secret.payment_gateway.name
}

output "third_party_apis_secret_arn" {
  description = "ARN of the third party APIs credentials secret"
  value       = aws_secretsmanager_secret.third_party_apis.arn
}

output "third_party_apis_secret_name" {
  description = "Name of the third party APIs credentials secret"
  value       = aws_secretsmanager_secret.third_party_apis.name
}

# ===========================================
# SERVICE CREDENTIALS
# ===========================================

output "service_secret_arns" {
  description = "Map of microservice secret ARNs"
  value = {
    for name, secret in aws_secretsmanager_secret.service_credentials : name => secret.arn
  }
}

output "service_secret_names" {
  description = "Map of microservice secret names"
  value = {
    for name, secret in aws_secretsmanager_secret.service_credentials : name => secret.name
  }
}

# ===========================================
# IAM POLICIES
# ===========================================

output "secrets_read_policy_arn" {
  description = "ARN of the IAM policy for reading secrets"
  value       = aws_iam_policy.secrets_read.arn
}

output "secrets_full_policy_arn" {
  description = "ARN of the IAM policy for full secrets management"
  value       = aws_iam_policy.secrets_full.arn
}

# ===========================================
# ALL SECRETS MAP
# ===========================================

output "secrets" {
  description = "Map of all secret ARNs"
  value = {
    app_secrets       = aws_secretsmanager_secret.app_secrets.arn
    database          = aws_secretsmanager_secret.database.arn
    redis             = aws_secretsmanager_secret.redis.arn
    payment_gateway   = aws_secretsmanager_secret.payment_gateway.arn
    third_party_apis  = aws_secretsmanager_secret.third_party_apis.arn
  }
}

output "secret_names" {
  description = "Map of all secret names for easy reference"
  value = {
    app_secrets       = aws_secretsmanager_secret.app_secrets.name
    database          = aws_secretsmanager_secret.database.name
    redis             = aws_secretsmanager_secret.redis.name
    payment_gateway   = aws_secretsmanager_secret.payment_gateway.name
    third_party_apis  = aws_secretsmanager_secret.third_party_apis.name
  }
}

# ===========================================
# SECRET ROTATION OUTPUTS
# Addresses: CRITICAL Finding DATA-002
# ===========================================

output "rotation_enabled" {
  description = "Map of secrets with rotation enabled status"
  value = {
    database             = var.enable_database_rotation
    app_secrets          = var.enable_app_secrets_rotation
    encryption_keys      = var.enable_encryption_key_rotation
    service_credentials  = var.enable_service_credentials_rotation
  }
}

output "rotation_schedules" {
  description = "Map of rotation schedules in days"
  value = {
    database             = var.enable_database_rotation ? var.database_rotation_days : null
    app_secrets          = var.enable_app_secrets_rotation ? var.app_secrets_rotation_days : null
    encryption_keys      = var.enable_encryption_key_rotation ? var.encryption_key_rotation_days : null
    service_credentials  = var.enable_service_credentials_rotation ? var.service_credentials_rotation_days : null
  }
}

output "database_rotation_lambda_arn" {
  description = "ARN of the database credentials rotation Lambda function"
  value       = var.enable_database_rotation ? aws_lambda_function.database_rotation[0].arn : null
}

output "app_secrets_rotation_lambda_arn" {
  description = "ARN of the application secrets rotation Lambda function"
  value       = var.enable_app_secrets_rotation ? aws_lambda_function.app_secrets_rotation[0].arn : null
}

output "encryption_key_rotation_lambda_arn" {
  description = "ARN of the encryption key rotation Lambda function"
  value       = var.enable_encryption_key_rotation ? aws_lambda_function.encryption_key_rotation[0].arn : null
}

output "service_credentials_rotation_lambda_arn" {
  description = "ARN of the service credentials rotation Lambda function"
  value       = var.enable_service_credentials_rotation ? aws_lambda_function.service_credentials_rotation[0].arn : null
}

output "rotation_lambda_arns" {
  description = "Map of all rotation Lambda function ARNs"
  value = {
    database            = var.enable_database_rotation ? aws_lambda_function.database_rotation[0].arn : null
    app_secrets         = var.enable_app_secrets_rotation ? aws_lambda_function.app_secrets_rotation[0].arn : null
    encryption_keys     = var.enable_encryption_key_rotation ? aws_lambda_function.encryption_key_rotation[0].arn : null
    service_credentials = var.enable_service_credentials_rotation ? aws_lambda_function.service_credentials_rotation[0].arn : null
  }
}

# ===========================================
# ROTATION CONFIGURATION SUMMARY
# ===========================================

output "rotation_summary" {
  description = "Summary of all rotation configurations for compliance reporting"
  value = {
    database = {
      enabled             = var.enable_database_rotation
      rotation_days       = var.database_rotation_days
      secret_arn          = aws_secretsmanager_secret.database.arn
      compliant           = var.enable_database_rotation && var.database_rotation_days <= 90
    }
    app_secrets = {
      enabled             = var.enable_app_secrets_rotation
      rotation_days       = var.app_secrets_rotation_days
      secret_arn          = aws_secretsmanager_secret.app_secrets.arn
      compliant           = var.enable_app_secrets_rotation && var.app_secrets_rotation_days <= 90
    }
    encryption_keys = {
      enabled             = var.enable_encryption_key_rotation
      rotation_days       = var.encryption_key_rotation_days
      secret_arn          = aws_secretsmanager_secret.app_secrets.arn  # Encryption keys are in app_secrets
      compliant           = var.enable_encryption_key_rotation && var.encryption_key_rotation_days <= 90
    }
    service_credentials = {
      enabled             = var.enable_service_credentials_rotation
      rotation_days       = var.service_credentials_rotation_days
      service_count       = length(var.microservice_names)
      compliant           = var.enable_service_credentials_rotation && var.service_credentials_rotation_days <= 90
    }
    overall_compliant   = (
      var.enable_database_rotation && var.database_rotation_days <= 90 &&
      var.enable_app_secrets_rotation && var.app_secrets_rotation_days <= 90 &&
      var.enable_encryption_key_rotation && var.encryption_key_rotation_days <= 90 &&
      var.enable_service_credentials_rotation && var.service_credentials_rotation_days <= 90
    )
  }
}
