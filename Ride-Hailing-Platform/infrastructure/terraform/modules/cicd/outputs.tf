# ===========================================
# RideFlow CI/CD Module Outputs
# ===========================================

# ===========================================
# CODEPIPELINE
# ===========================================
output "pipeline_arn" {
  description = "ARN of the CodePipeline"
  value       = aws_codepipeline.main.arn
}

output "pipeline_name" {
  description = "Name of the CodePipeline"
  value       = aws_codepipeline.main.name
}

output "pipeline_url" {
  description = "URL to the CodePipeline in AWS Console"
  value       = "https://${data.aws_region.current.name}.console.aws.amazon.com/codesuite/codepipeline/pipelines/${aws_codepipeline.main.name}/view"
}

# ===========================================
# CODEBUILD PROJECTS
# ===========================================
output "codebuild_project_arns" {
  description = "ARNs of all CodeBuild projects"
  value = {
    build          = aws_codebuild_project.build.arn
    test           = aws_codebuild_project.test.arn
    deploy_staging = aws_codebuild_project.deploy_staging.arn
    deploy_prod    = aws_codebuild_project.deploy_prod.arn
  }
}

output "codebuild_project_names" {
  description = "Names of all CodeBuild projects"
  value = {
    build          = aws_codebuild_project.build.name
    test           = aws_codebuild_project.test.name
    deploy_staging = aws_codebuild_project.deploy_staging.name
    deploy_prod    = aws_codebuild_project.deploy_prod.name
  }
}

output "codebuild_build_project_arn" {
  description = "ARN of the build CodeBuild project"
  value       = aws_codebuild_project.build.arn
}

output "codebuild_test_project_arn" {
  description = "ARN of the test CodeBuild project"
  value       = aws_codebuild_project.test.arn
}

output "codebuild_deploy_staging_project_arn" {
  description = "ARN of the staging deploy CodeBuild project"
  value       = aws_codebuild_project.deploy_staging.arn
}

output "codebuild_deploy_prod_project_arn" {
  description = "ARN of the production deploy CodeBuild project"
  value       = aws_codebuild_project.deploy_prod.arn
}

# ===========================================
# ARTIFACT BUCKET
# ===========================================
output "artifact_bucket_name" {
  description = "Name of the S3 bucket for pipeline artifacts"
  value       = aws_s3_bucket.artifacts.bucket
}

output "artifact_bucket_arn" {
  description = "ARN of the S3 bucket for pipeline artifacts"
  value       = aws_s3_bucket.artifacts.arn
}

# ===========================================
# GITHUB CONNECTION
# ===========================================
output "codestar_connection_arn" {
  description = "ARN of the CodeStar connection for GitHub"
  value       = aws_codestarconnections_connection.github.arn
}

output "codestar_connection_status" {
  description = "Status of the CodeStar connection (must be AVAILABLE to use)"
  value       = aws_codestarconnections_connection.github.connection_status
}

# ===========================================
# SNS TOPICS
# ===========================================
output "notification_topic_arn" {
  description = "ARN of the SNS topic for pipeline notifications"
  value       = aws_sns_topic.pipeline_notifications.arn
}

output "approval_topic_arn" {
  description = "ARN of the SNS topic for manual approval notifications"
  value       = aws_sns_topic.approval.arn
}

# ===========================================
# IAM ROLES
# ===========================================
output "codepipeline_role_arn" {
  description = "ARN of the CodePipeline IAM role"
  value       = aws_iam_role.codepipeline.arn
}

output "codebuild_role_arn" {
  description = "ARN of the CodeBuild IAM role"
  value       = aws_iam_role.codebuild.arn
}

# ===========================================
# KMS
# ===========================================
output "pipeline_kms_key_arn" {
  description = "ARN of the KMS key for pipeline encryption"
  value       = aws_kms_key.pipeline.arn
}

output "pipeline_kms_key_id" {
  description = "ID of the KMS key for pipeline encryption"
  value       = aws_kms_key.pipeline.key_id
}

# ===========================================
# CLOUDWATCH
# ===========================================
output "cloudwatch_log_groups" {
  description = "CloudWatch log group names for CodeBuild projects"
  value = {
    build  = aws_cloudwatch_log_group.build.name
    test   = aws_cloudwatch_log_group.test.name
    deploy = aws_cloudwatch_log_group.deploy.name
  }
}

output "cloudwatch_dashboard_name" {
  description = "Name of the CloudWatch dashboard for the pipeline"
  value       = aws_cloudwatch_dashboard.pipeline.dashboard_name
}

# ===========================================
# SECURITY GROUP
# ===========================================
output "codebuild_security_group_id" {
  description = "Security group ID for CodeBuild projects"
  value       = aws_security_group.codebuild.id
}
