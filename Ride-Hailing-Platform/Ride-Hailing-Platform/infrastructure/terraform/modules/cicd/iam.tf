# ===========================================
# RideFlow CI/CD Module IAM Roles and Policies
# ===========================================

# ===========================================
# CODEPIPELINE IAM ROLE
# ===========================================
resource "aws_iam_role" "codepipeline" {
  name = "${var.resource_prefix}-codepipeline-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "codepipeline.amazonaws.com"
      }
    }]
  })

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-codepipeline-role"
  })
}

resource "aws_iam_role_policy" "codepipeline" {
  name = "${var.resource_prefix}-codepipeline-policy"
  role = aws_iam_role.codepipeline.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      # S3 permissions for artifacts
      {
        Sid    = "S3ArtifactBucket"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:GetObjectVersion",
          "s3:GetBucketVersioning",
          "s3:PutObject",
          "s3:PutObjectAcl",
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.artifacts.arn,
          "${aws_s3_bucket.artifacts.arn}/*"
        ]
      },
      # CodeStar connection for GitHub
      {
        Sid    = "CodeStarConnection"
        Effect = "Allow"
        Action = [
          "codestar-connections:UseConnection"
        ]
        Resource = aws_codestarconnections_connection.github.arn
      },
      # CodeBuild permissions
      {
        Sid    = "CodeBuild"
        Effect = "Allow"
        Action = [
          "codebuild:BatchGetBuilds",
          "codebuild:StartBuild",
          "codebuild:StopBuild"
        ]
        Resource = [
          aws_codebuild_project.build.arn,
          aws_codebuild_project.test.arn,
          aws_codebuild_project.deploy_staging.arn,
          aws_codebuild_project.deploy_prod.arn
        ]
      },
      # SNS permissions for notifications and approvals
      {
        Sid    = "SNS"
        Effect = "Allow"
        Action = [
          "sns:Publish"
        ]
        Resource = [
          aws_sns_topic.pipeline_notifications.arn,
          aws_sns_topic.approval.arn
        ]
      },
      # KMS permissions
      {
        Sid    = "KMS"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:GenerateDataKey",
          "kms:DescribeKey"
        ]
        Resource = aws_kms_key.pipeline.arn
      },
      # EKS permissions for deployment validation - scoped to rideflow clusters
      {
        Sid    = "EKS"
        Effect = "Allow"
        Action = [
          "eks:DescribeCluster",
          "eks:ListClusters"
        ]
        Resource = "arn:aws:eks:${local.region}:${local.account_id}:cluster/${var.resource_prefix}-*"
      },
      # ECR GetAuthorizationToken requires "*" resource (AWS limitation)
      {
        Sid    = "ECRAuth"
        Effect = "Allow"
        Action = [
          "ecr:GetAuthorizationToken"
        ]
        Resource = "*"
      },
      # ECR permissions for image validation - scoped to rideflow repos
      {
        Sid    = "ECRImages"
        Effect = "Allow"
        Action = [
          "ecr:DescribeImages",
          "ecr:DescribeRepositories"
        ]
        Resource = "arn:aws:ecr:${local.region}:${local.account_id}:repository/${var.resource_prefix}-*"
      }
    ]
  })
}

# ===========================================
# CODEBUILD IAM ROLE
# ===========================================
resource "aws_iam_role" "codebuild" {
  name = "${var.resource_prefix}-codebuild-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "codebuild.amazonaws.com"
      }
    }]
  })

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-codebuild-role"
  })
}

resource "aws_iam_role_policy" "codebuild" {
  name = "${var.resource_prefix}-codebuild-policy"
  role = aws_iam_role.codebuild.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      # CloudWatch Logs permissions
      {
        Sid    = "CloudWatchLogs"
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = [
          "${aws_cloudwatch_log_group.build.arn}:*",
          "${aws_cloudwatch_log_group.test.arn}:*",
          "${aws_cloudwatch_log_group.deploy.arn}:*"
        ]
      },
      # S3 permissions for artifacts
      {
        Sid    = "S3ArtifactBucket"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:GetObjectVersion",
          "s3:PutObject",
          "s3:ListBucket"
        ]
        Resource = [
          aws_s3_bucket.artifacts.arn,
          "${aws_s3_bucket.artifacts.arn}/*"
        ]
      },
      # ECR GetAuthorizationToken requires "*" resource (AWS limitation)
      {
        Sid    = "ECRAuth"
        Effect = "Allow"
        Action = [
          "ecr:GetAuthorizationToken"
        ]
        Resource = "*"
      },
      {
        Sid    = "ECRPush"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:GetDownloadUrlForLayer",
          "ecr:BatchGetImage",
          "ecr:PutImage",
          "ecr:InitiateLayerUpload",
          "ecr:UploadLayerPart",
          "ecr:CompleteLayerUpload",
          "ecr:DescribeImages",
          "ecr:DescribeRepositories",
          "ecr:ListImages"
        ]
        Resource = "arn:aws:ecr:${local.region}:${local.account_id}:repository/*"
      },
      # EKS permissions for deployments - scoped to rideflow clusters
      {
        Sid    = "EKS"
        Effect = "Allow"
        Action = [
          "eks:DescribeCluster",
          "eks:ListClusters",
          "eks:DescribeNodegroup",
          "eks:ListNodegroups"
        ]
        Resource = [
          "arn:aws:eks:${local.region}:${local.account_id}:cluster/${var.resource_prefix}-*",
          "arn:aws:eks:${local.region}:${local.account_id}:nodegroup/${var.resource_prefix}-*/*/*"
        ]
      },
      # STS for EKS authentication - scoped to deployer role
      {
        Sid    = "STSAssumeRole"
        Effect = "Allow"
        Action = [
          "sts:AssumeRole"
        ]
        Resource = aws_iam_role.eks_deployer.arn
      },
      {
        Sid    = "STSGetCallerIdentity"
        Effect = "Allow"
        Action = [
          "sts:GetCallerIdentity"
        ]
        Resource = "*"
      },
      # KMS permissions
      {
        Sid    = "KMS"
        Effect = "Allow"
        Action = [
          "kms:Decrypt",
          "kms:Encrypt",
          "kms:GenerateDataKey",
          "kms:DescribeKey"
        ]
        Resource = aws_kms_key.pipeline.arn
      },
      # VPC describe permissions for CodeBuild in VPC (read-only, requires "*")
      {
        Sid    = "VPCDescribe"
        Effect = "Allow"
        Action = [
          "ec2:DescribeNetworkInterfaces",
          "ec2:DescribeSubnets",
          "ec2:DescribeSecurityGroups",
          "ec2:DescribeDhcpOptions",
          "ec2:DescribeVpcs"
        ]
        Resource = "*"
      },
      # VPC network interface management - scoped to VPC
      {
        Sid    = "VPCNetworkInterfaces"
        Effect = "Allow"
        Action = [
          "ec2:CreateNetworkInterface",
          "ec2:DeleteNetworkInterface"
        ]
        Resource = [
          "arn:aws:ec2:${local.region}:${local.account_id}:network-interface/*",
          "arn:aws:ec2:${local.region}:${local.account_id}:subnet/*",
          "arn:aws:ec2:${local.region}:${local.account_id}:security-group/*"
        ]
      },
      # Secrets Manager for retrieving secrets during build
      {
        Sid    = "SecretsManager"
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "secretsmanager:DescribeSecret"
        ]
        Resource = "arn:aws:secretsmanager:${local.region}:${local.account_id}:secret:${var.resource_prefix}*"
      },
      # SSM Parameter Store for configuration
      {
        Sid    = "SSM"
        Effect = "Allow"
        Action = [
          "ssm:GetParameter",
          "ssm:GetParameters",
          "ssm:GetParametersByPath"
        ]
        Resource = "arn:aws:ssm:${local.region}:${local.account_id}:parameter/${var.resource_prefix}/*"
      },
      # CodeBuild report groups
      {
        Sid    = "CodeBuildReports"
        Effect = "Allow"
        Action = [
          "codebuild:CreateReportGroup",
          "codebuild:CreateReport",
          "codebuild:UpdateReport",
          "codebuild:BatchPutTestCases",
          "codebuild:BatchPutCodeCoverages"
        ]
        Resource = "arn:aws:codebuild:${local.region}:${local.account_id}:report-group/${var.resource_prefix}*"
      }
    ]
  })
}

# ===========================================
# CODEBUILD VPC NETWORK INTERFACE POLICY
# ===========================================
resource "aws_iam_role_policy" "codebuild_vpc" {
  name = "${var.resource_prefix}-codebuild-vpc-policy"
  role = aws_iam_role.codebuild.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "VPCNetworkInterface"
        Effect = "Allow"
        Action = [
          "ec2:CreateNetworkInterfacePermission"
        ]
        Resource = "arn:aws:ec2:${local.region}:${local.account_id}:network-interface/*"
        Condition = {
          StringEquals = {
            "ec2:Subnet" = [for subnet in var.private_subnet_ids : "arn:aws:ec2:${local.region}:${local.account_id}:subnet/${subnet}"]
            "ec2:AuthorizedService" = "codebuild.amazonaws.com"
          }
        }
      }
    ]
  })
}

# ===========================================
# EKS DEPLOYMENT ROLE FOR CODEBUILD
# ===========================================
resource "aws_iam_role" "eks_deployer" {
  name = "${var.resource_prefix}-eks-deployer-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Action = "sts:AssumeRole"
        Effect = "Allow"
        Principal = {
          AWS = aws_iam_role.codebuild.arn
        }
      }
    ]
  })

  tags = merge(var.tags, {
    Name = "${var.resource_prefix}-eks-deployer-role"
  })
}

resource "aws_iam_role_policy" "eks_deployer" {
  name = "${var.resource_prefix}-eks-deployer-policy"
  role = aws_iam_role.eks_deployer.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EKSAccess"
        Effect = "Allow"
        Action = [
          "eks:DescribeCluster",
          "eks:ListClusters",
          "eks:DescribeNodegroup",
          "eks:ListNodegroups",
          "eks:AccessKubernetesApi"
        ]
        Resource = [
          "arn:aws:eks:${local.region}:${local.account_id}:cluster/${var.resource_prefix}-*",
          "arn:aws:eks:${local.region}:${local.account_id}:nodegroup/${var.resource_prefix}-*/*/*"
        ]
      },
      {
        Sid    = "STS"
        Effect = "Allow"
        Action = [
          "sts:GetCallerIdentity"
        ]
        Resource = "*"
      }
    ]
  })
}

# ===========================================
# ADDITIONAL POLICY ATTACHMENTS
# ===========================================

# Attach AWS managed policy for CodeBuild VPC access
resource "aws_iam_role_policy_attachment" "codebuild_vpc_access" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonVPCFullAccess"
  role       = aws_iam_role.codebuild.name
}

# ===========================================
# SERVICE-LINKED ROLE CHECK
# ===========================================
# Note: The CodeBuild service-linked role is automatically created by AWS.
# If it doesn't exist, you may need to create it manually or ensure
# the appropriate permissions are in place.
