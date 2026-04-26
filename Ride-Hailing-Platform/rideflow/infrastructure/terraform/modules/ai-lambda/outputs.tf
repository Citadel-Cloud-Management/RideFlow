# ===========================================
# AI Lambda Module Outputs
# ===========================================

output "ai_api_endpoint" {
  description = "API Gateway endpoint for AI services"
  value       = aws_apigatewayv2_api.ai_api.api_endpoint
}

output "ai_api_id" {
  description = "API Gateway ID"
  value       = aws_apigatewayv2_api.ai_api.id
}

output "ai_prediction_function_arn" {
  description = "ARN of AI prediction Lambda function"
  value       = aws_lambda_function.ai_prediction.arn
}

output "ai_prediction_function_name" {
  description = "Name of AI prediction Lambda function"
  value       = aws_lambda_function.ai_prediction.function_name
}

output "demand_prediction_function_arn" {
  description = "ARN of demand prediction Lambda function"
  value       = aws_lambda_function.demand_prediction.arn
}

output "fraud_detection_function_arn" {
  description = "ARN of fraud detection Lambda function"
  value       = aws_lambda_function.fraud_detection.arn
}

output "ml_models_bucket_name" {
  description = "S3 bucket name for ML models"
  value       = aws_s3_bucket.ml_models.id
}

output "ml_models_bucket_arn" {
  description = "S3 bucket ARN for ML models"
  value       = aws_s3_bucket.ml_models.arn
}

output "lambda_security_group_id" {
  description = "Security group ID for Lambda functions"
  value       = aws_security_group.ai_lambda.id
}

output "lambda_role_arn" {
  description = "IAM role ARN for Lambda functions"
  value       = aws_iam_role.ai_lambda.arn
}

# Cost tracking outputs
output "cost_endpoints" {
  description = "API endpoints with pricing info"
  value = {
    ai_prediction = {
      endpoint       = "${aws_apigatewayv2_api.ai_api.api_endpoint}/${var.environment}/predict"
      pricing_model  = "pay-per-request"
      cost_per_1m_requests = "$0.20 + compute time"
    }
    demand_prediction = {
      endpoint       = "${aws_apigatewayv2_api.ai_api.api_endpoint}/${var.environment}/predict/demand"
      pricing_model  = "pay-per-request"
      cost_per_1m_requests = "$0.20 + compute time"
    }
    fraud_detection = {
      endpoint       = "${aws_apigatewayv2_api.ai_api.api_endpoint}/${var.environment}/predict/fraud"
      pricing_model  = "pay-per-request"
      cost_per_1m_requests = "$0.20 + compute time"
    }
  }
}
