# ===========================================
# RideFlow CI/CD Module (AWS CodePipeline & CodeBuild)
# ===========================================

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
  region     = data.aws_region.current.name
}

# ===========================================
# S3 BUCKET FOR PIPELINE ARTIFACTS
# ===========================================
resource "aws_s3_bucket" "artifacts" {
  bucket        = "${var.resource_prefix}-pipeline-artifacts-${local.account_id}"
  force_destroy = var.environment != "prod"

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-pipeline-artifacts"
  })
}

resource "aws_s3_bucket_versioning" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm     = "aws:kms"
      kms_master_key_id = aws_kms_key.pipeline.arn
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id

  rule {
    id     = "cleanup-old-artifacts"
    status = "Enabled"

    expiration {
      days = var.artifact_retention_days
    }

    noncurrent_version_expiration {
      noncurrent_days = 30
    }
  }
}

resource "aws_s3_bucket_public_access_block" "artifacts" {
  bucket = aws_s3_bucket.artifacts.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# ===========================================
# KMS KEY FOR PIPELINE ENCRYPTION
# ===========================================
resource "aws_kms_key" "pipeline" {
  description             = "KMS key for ${var.resource_prefix} pipeline encryption"
  deletion_window_in_days = 7
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "Enable IAM User Permissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${local.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "Allow CodePipeline and CodeBuild"
        Effect = "Allow"
        Principal = {
          Service = [
            "codepipeline.amazonaws.com",
            "codebuild.amazonaws.com"
          ]
        }
        Action = [
          "kms:Encrypt",
          "kms:Decrypt",
          "kms:ReEncrypt*",
          "kms:GenerateDataKey*",
          "kms:DescribeKey"
        ]
        Resource = "*"
      }
    ]
  })

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-pipeline-kms"
  })
}

resource "aws_kms_alias" "pipeline" {
  name          = "alias/${var.resource_prefix}-pipeline"
  target_key_id = aws_kms_key.pipeline.key_id
}

# ===========================================
# CODESTAR CONNECTION FOR GITHUB
# ===========================================
resource "aws_codestarconnections_connection" "github" {
  name          = "${var.resource_prefix}-github"
  provider_type = "GitHub"

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-github-connection"
  })
}

# ===========================================
# SNS TOPIC FOR PIPELINE NOTIFICATIONS
# ===========================================
resource "aws_sns_topic" "pipeline_notifications" {
  name              = "${var.resource_prefix}-pipeline-notifications"
  kms_master_key_id = aws_kms_key.pipeline.id

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-pipeline-notifications"
  })
}

resource "aws_sns_topic_policy" "pipeline_notifications" {
  arn = aws_sns_topic.pipeline_notifications.arn

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowCodePipelinePublish"
        Effect = "Allow"
        Principal = {
          Service = "codestar-notifications.amazonaws.com"
        }
        Action   = "sns:Publish"
        Resource = aws_sns_topic.pipeline_notifications.arn
      }
    ]
  })
}

resource "aws_sns_topic_subscription" "pipeline_email" {
  count     = length(var.notification_emails)
  topic_arn = aws_sns_topic.pipeline_notifications.arn
  protocol  = "email"
  endpoint  = var.notification_emails[count.index]
}

# ===========================================
# SNS TOPIC FOR MANUAL APPROVAL
# ===========================================
resource "aws_sns_topic" "approval" {
  name              = "${var.resource_prefix}-pipeline-approval"
  kms_master_key_id = aws_kms_key.pipeline.id

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-pipeline-approval"
  })
}

resource "aws_sns_topic_subscription" "approval_email" {
  count     = length(var.approval_emails)
  topic_arn = aws_sns_topic.approval.arn
  protocol  = "email"
  endpoint  = var.approval_emails[count.index]
}

# ===========================================
# CLOUDWATCH LOG GROUPS FOR CODEBUILD
# ===========================================
resource "aws_cloudwatch_log_group" "build" {
  name              = "/aws/codebuild/${var.resource_prefix}-build"
  retention_in_days = var.log_retention_days

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-build-logs"
  })
}

resource "aws_cloudwatch_log_group" "test" {
  name              = "/aws/codebuild/${var.resource_prefix}-test"
  retention_in_days = var.log_retention_days

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-test-logs"
  })
}

resource "aws_cloudwatch_log_group" "deploy" {
  name              = "/aws/codebuild/${var.resource_prefix}-deploy"
  retention_in_days = var.log_retention_days

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-deploy-logs"
  })
}

# ===========================================
# CODEBUILD PROJECT - BUILD DOCKER IMAGES
# ===========================================
resource "aws_codebuild_project" "build" {
  name           = "${var.resource_prefix}-build"
  description    = "Build Docker images for RideFlow services"
  build_timeout  = var.build_timeout
  service_role   = aws_iam_role.codebuild.arn
  encryption_key = aws_kms_key.pipeline.arn

  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    compute_type                = var.build_compute_type
    image                       = var.build_image
    type                        = "LINUX_CONTAINER"
    image_pull_credentials_type = "CODEBUILD"
    privileged_mode             = true

    environment_variable {
      name  = "AWS_ACCOUNT_ID"
      value = local.account_id
    }

    environment_variable {
      name  = "AWS_REGION"
      value = local.region
    }

    environment_variable {
      name  = "ENVIRONMENT"
      value = var.environment
    }

    dynamic "environment_variable" {
      for_each = var.ecr_repository_urls
      content {
        name  = "ECR_REPO_${upper(replace(environment_variable.key, "-", "_"))}"
        value = environment_variable.value
      }
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.build.name
      stream_name = "build"
    }
  }

  source {
    type      = "CODEPIPELINE"
    buildspec = var.buildspec_build
  }

  vpc_config {
    vpc_id             = var.vpc_id
    subnets            = var.private_subnet_ids
    security_group_ids = [aws_security_group.codebuild.id]
  }

  cache {
    type  = "LOCAL"
    modes = ["LOCAL_DOCKER_LAYER_CACHE", "LOCAL_SOURCE_CACHE"]
  }

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-build"
  })
}

# ===========================================
# CODEBUILD PROJECT - RUN TESTS
# ===========================================
resource "aws_codebuild_project" "test" {
  name           = "${var.resource_prefix}-test"
  description    = "Run tests for RideFlow services"
  build_timeout  = var.test_timeout
  service_role   = aws_iam_role.codebuild.arn
  encryption_key = aws_kms_key.pipeline.arn

  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    compute_type                = var.build_compute_type
    image                       = var.build_image
    type                        = "LINUX_CONTAINER"
    image_pull_credentials_type = "CODEBUILD"
    privileged_mode             = true

    environment_variable {
      name  = "AWS_ACCOUNT_ID"
      value = local.account_id
    }

    environment_variable {
      name  = "AWS_REGION"
      value = local.region
    }

    environment_variable {
      name  = "ENVIRONMENT"
      value = var.environment
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.test.name
      stream_name = "test"
    }
  }

  source {
    type      = "CODEPIPELINE"
    buildspec = var.buildspec_test
  }

  vpc_config {
    vpc_id             = var.vpc_id
    subnets            = var.private_subnet_ids
    security_group_ids = [aws_security_group.codebuild.id]
  }

  cache {
    type  = "LOCAL"
    modes = ["LOCAL_SOURCE_CACHE"]
  }

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-test"
  })
}

# ===========================================
# CODEBUILD PROJECT - DEPLOY TO EKS (STAGING)
# ===========================================
resource "aws_codebuild_project" "deploy_staging" {
  name           = "${var.resource_prefix}-deploy-staging"
  description    = "Deploy RideFlow services to EKS staging"
  build_timeout  = var.deploy_timeout
  service_role   = aws_iam_role.codebuild.arn
  encryption_key = aws_kms_key.pipeline.arn

  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    compute_type                = var.build_compute_type
    image                       = var.build_image
    type                        = "LINUX_CONTAINER"
    image_pull_credentials_type = "CODEBUILD"

    environment_variable {
      name  = "AWS_ACCOUNT_ID"
      value = local.account_id
    }

    environment_variable {
      name  = "AWS_REGION"
      value = local.region
    }

    environment_variable {
      name  = "ENVIRONMENT"
      value = "staging"
    }

    environment_variable {
      name  = "EKS_CLUSTER_NAME"
      value = var.eks_cluster_name
    }

    environment_variable {
      name  = "KUBERNETES_NAMESPACE"
      value = var.staging_namespace
    }

    dynamic "environment_variable" {
      for_each = var.ecr_repository_urls
      content {
        name  = "ECR_REPO_${upper(replace(environment_variable.key, "-", "_"))}"
        value = environment_variable.value
      }
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.deploy.name
      stream_name = "deploy-staging"
    }
  }

  source {
    type      = "CODEPIPELINE"
    buildspec = var.buildspec_deploy
  }

  vpc_config {
    vpc_id             = var.vpc_id
    subnets            = var.private_subnet_ids
    security_group_ids = [aws_security_group.codebuild.id]
  }

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-deploy-staging"
  })
}

# ===========================================
# CODEBUILD PROJECT - DEPLOY TO EKS (PRODUCTION)
# ===========================================
resource "aws_codebuild_project" "deploy_prod" {
  name           = "${var.resource_prefix}-deploy-prod"
  description    = "Deploy RideFlow services to EKS production"
  build_timeout  = var.deploy_timeout
  service_role   = aws_iam_role.codebuild.arn
  encryption_key = aws_kms_key.pipeline.arn

  artifacts {
    type = "CODEPIPELINE"
  }

  environment {
    compute_type                = var.build_compute_type
    image                       = var.build_image
    type                        = "LINUX_CONTAINER"
    image_pull_credentials_type = "CODEBUILD"

    environment_variable {
      name  = "AWS_ACCOUNT_ID"
      value = local.account_id
    }

    environment_variable {
      name  = "AWS_REGION"
      value = local.region
    }

    environment_variable {
      name  = "ENVIRONMENT"
      value = "prod"
    }

    environment_variable {
      name  = "EKS_CLUSTER_NAME"
      value = var.eks_cluster_name
    }

    environment_variable {
      name  = "KUBERNETES_NAMESPACE"
      value = var.prod_namespace
    }

    dynamic "environment_variable" {
      for_each = var.ecr_repository_urls
      content {
        name  = "ECR_REPO_${upper(replace(environment_variable.key, "-", "_"))}"
        value = environment_variable.value
      }
    }
  }

  logs_config {
    cloudwatch_logs {
      group_name  = aws_cloudwatch_log_group.deploy.name
      stream_name = "deploy-prod"
    }
  }

  source {
    type      = "CODEPIPELINE"
    buildspec = var.buildspec_deploy
  }

  vpc_config {
    vpc_id             = var.vpc_id
    subnets            = var.private_subnet_ids
    security_group_ids = [aws_security_group.codebuild.id]
  }

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-deploy-prod"
  })
}

# ===========================================
# SECURITY GROUP FOR CODEBUILD
# ===========================================
resource "aws_security_group" "codebuild" {
  name        = "${var.resource_prefix}-codebuild-sg"
  description = "Security group for CodeBuild projects"
  vpc_id      = var.vpc_id

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
    description = "Allow all outbound traffic"
  }

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-codebuild-sg"
  })
}

# ===========================================
# CODEPIPELINE
# ===========================================
resource "aws_codepipeline" "main" {
  name     = "${var.resource_prefix}-pipeline"
  role_arn = aws_iam_role.codepipeline.arn

  artifact_store {
    location = aws_s3_bucket.artifacts.bucket
    type     = "S3"

    encryption_key {
      id   = aws_kms_key.pipeline.arn
      type = "KMS"
    }
  }

  # Stage 1: Source from GitHub
  stage {
    name = "Source"

    action {
      name             = "GitHub_Source"
      category         = "Source"
      owner            = "AWS"
      provider         = "CodeStarSourceConnection"
      version          = "1"
      output_artifacts = ["source_output"]

      configuration = {
        ConnectionArn    = aws_codestarconnections_connection.github.arn
        FullRepositoryId = var.github_repo
        BranchName       = var.github_branch
        DetectChanges    = "true"
      }
    }
  }

  # Stage 2: Build Docker Images
  stage {
    name = "Build"

    action {
      name             = "Build_Docker_Images"
      category         = "Build"
      owner            = "AWS"
      provider         = "CodeBuild"
      input_artifacts  = ["source_output"]
      output_artifacts = ["build_output"]
      version          = "1"

      configuration = {
        ProjectName = aws_codebuild_project.build.name
      }
    }

    action {
      name             = "Run_Tests"
      category         = "Test"
      owner            = "AWS"
      provider         = "CodeBuild"
      input_artifacts  = ["source_output"]
      output_artifacts = ["test_output"]
      version          = "1"
      run_order        = 1

      configuration = {
        ProjectName = aws_codebuild_project.test.name
      }
    }
  }

  # Stage 3: Deploy to Staging
  stage {
    name = "Deploy-Staging"

    action {
      name            = "Deploy_to_Staging"
      category        = "Build"
      owner           = "AWS"
      provider        = "CodeBuild"
      input_artifacts = ["build_output"]
      version         = "1"

      configuration = {
        ProjectName = aws_codebuild_project.deploy_staging.name
      }
    }
  }

  # Stage 4: Manual Approval
  stage {
    name = "Approve"

    action {
      name     = "Manual_Approval"
      category = "Approval"
      owner    = "AWS"
      provider = "Manual"
      version  = "1"

      configuration = {
        NotificationArn = aws_sns_topic.approval.arn
        CustomData      = "Please review the staging deployment before approving production deployment for ${var.resource_prefix}"
      }
    }
  }

  # Stage 5: Deploy to Production
  stage {
    name = "Deploy-Prod"

    action {
      name            = "Deploy_to_Production"
      category        = "Build"
      owner           = "AWS"
      provider        = "CodeBuild"
      input_artifacts = ["build_output"]
      version         = "1"

      configuration = {
        ProjectName = aws_codebuild_project.deploy_prod.name
      }
    }
  }

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-pipeline"
  })
}

# ===========================================
# PIPELINE NOTIFICATIONS
# ===========================================
resource "aws_codestarnotifications_notification_rule" "pipeline" {
  name        = "${var.resource_prefix}-pipeline-notifications"
  detail_type = "FULL"
  resource    = aws_codepipeline.main.arn

  event_type_ids = [
    "codepipeline-pipeline-pipeline-execution-started",
    "codepipeline-pipeline-pipeline-execution-succeeded",
    "codepipeline-pipeline-pipeline-execution-failed",
    "codepipeline-pipeline-pipeline-execution-canceled",
    "codepipeline-pipeline-manual-approval-needed",
    "codepipeline-pipeline-manual-approval-succeeded",
    "codepipeline-pipeline-manual-approval-failed"
  ]

  target {
    address = aws_sns_topic.pipeline_notifications.arn
    type    = "SNS"
  }

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-pipeline-notifications"
  })
}

# ===========================================
# CLOUDWATCH EVENT RULE FOR PIPELINE METRICS
# ===========================================
resource "aws_cloudwatch_event_rule" "pipeline_events" {
  name        = "${var.resource_prefix}-pipeline-events"
  description = "Capture CodePipeline execution events"

  event_pattern = jsonencode({
    source      = ["aws.codepipeline"]
    detail-type = ["CodePipeline Pipeline Execution State Change"]
    detail = {
      pipeline = [aws_codepipeline.main.name]
    }
  })

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-pipeline-events"
  })
}

resource "aws_cloudwatch_event_target" "pipeline_events" {
  rule      = aws_cloudwatch_event_rule.pipeline_events.name
  target_id = "SendToSNS"
  arn       = aws_sns_topic.pipeline_notifications.arn
}

# ===========================================
# CLOUDWATCH DASHBOARD FOR PIPELINE
# ===========================================
resource "aws_cloudwatch_dashboard" "pipeline" {
  dashboard_name = "${var.resource_prefix}-pipeline"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title  = "Pipeline Execution Status"
          region = local.region
          metrics = [
            ["AWS/CodePipeline", "SucceededPipelineExecutionCount", "PipelineName", aws_codepipeline.main.name, { stat = "Sum", period = 86400 }],
            [".", "FailedPipelineExecutionCount", ".", ".", { stat = "Sum", period = 86400 }]
          ]
          view = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title  = "CodeBuild Success Rate"
          region = local.region
          metrics = [
            ["AWS/CodeBuild", "SucceededBuilds", "ProjectName", aws_codebuild_project.build.name, { stat = "Sum", period = 86400 }],
            [".", "FailedBuilds", ".", ".", { stat = "Sum", period = 86400 }]
          ]
          view = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6
        properties = {
          title  = "Build Duration"
          region = local.region
          metrics = [
            ["AWS/CodeBuild", "Duration", "ProjectName", aws_codebuild_project.build.name, { stat = "Average", period = 3600 }],
            [".", ".", ".", aws_codebuild_project.test.name, { stat = "Average", period = 3600 }]
          ]
          view = "timeSeries"
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 6
        width  = 12
        height = 6
        properties = {
          title  = "Deploy Duration"
          region = local.region
          metrics = [
            ["AWS/CodeBuild", "Duration", "ProjectName", aws_codebuild_project.deploy_staging.name, { stat = "Average", period = 3600 }],
            [".", ".", ".", aws_codebuild_project.deploy_prod.name, { stat = "Average", period = 3600 }]
          ]
          view = "timeSeries"
        }
      }
    ]
  })
}
