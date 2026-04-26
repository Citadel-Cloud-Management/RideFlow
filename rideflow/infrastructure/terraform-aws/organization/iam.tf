# ===========================================
# IAM Configuration for Migration
# ClaudeMigrationRole with Phase-based Permissions
# ===========================================

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_iam_policy_document" "claude_migration_assume_role" {
  statement {
    sid     = "AllowAssumeFromAutomation"
    effect  = "Allow"
    actions = ["sts:AssumeRole"]

    principals {
      type = "AWS"
      identifiers = [
        "arn:aws:iam::${var.automation_account_id}:root"
      ]
    }

    condition {
      test     = "StringEquals"
      variable = "sts:ExternalId"
      values   = [var.external_id]
    }
  }

  statement {
    sid     = "AllowAssumeFromGitHubActions"
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = ["arn:aws:iam::${data.aws_caller_identity.current.account_id}:oidc-provider/token.actions.githubusercontent.com"]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_org}/${var.github_repo}:*"]
    }
  }
}

# ===========================================
# DISCOVERY (READ-ONLY) POLICY
# ===========================================

data "aws_iam_policy_document" "discovery_policy" {
  # EC2 Read
  statement {
    sid    = "EC2ReadOnly"
    effect = "Allow"
    actions = [
      "ec2:Describe*",
      "ec2:Get*"
    ]
    resources = ["*"]
  }

  # EKS Read
  statement {
    sid    = "EKSReadOnly"
    effect = "Allow"
    actions = [
      "eks:Describe*",
      "eks:List*"
    ]
    resources = ["*"]
  }

  # RDS Read
  statement {
    sid    = "RDSReadOnly"
    effect = "Allow"
    actions = [
      "rds:Describe*",
      "rds:List*"
    ]
    resources = ["*"]
  }

  # ElastiCache Read
  statement {
    sid    = "ElastiCacheReadOnly"
    effect = "Allow"
    actions = [
      "elasticache:Describe*",
      "elasticache:List*"
    ]
    resources = ["*"]
  }

  # S3 Read
  statement {
    sid    = "S3ReadOnly"
    effect = "Allow"
    actions = [
      "s3:GetBucket*",
      "s3:GetObject*",
      "s3:List*"
    ]
    resources = ["*"]
  }

  # IAM Read
  statement {
    sid    = "IAMReadOnly"
    effect = "Allow"
    actions = [
      "iam:Get*",
      "iam:List*"
    ]
    resources = ["*"]
  }

  # CloudWatch Read
  statement {
    sid    = "CloudWatchReadOnly"
    effect = "Allow"
    actions = [
      "cloudwatch:Describe*",
      "cloudwatch:Get*",
      "cloudwatch:List*",
      "logs:Describe*",
      "logs:Get*",
      "logs:FilterLogEvents"
    ]
    resources = ["*"]
  }

  # Cost Explorer Read
  statement {
    sid    = "CostExplorerReadOnly"
    effect = "Allow"
    actions = [
      "ce:Get*",
      "ce:Describe*",
      "ce:List*"
    ]
    resources = ["*"]
  }

  # Organizations Read
  statement {
    sid    = "OrganizationsReadOnly"
    effect = "Allow"
    actions = [
      "organizations:Describe*",
      "organizations:List*"
    ]
    resources = ["*"]
  }
}

# ===========================================
# BUILD & DEPLOY POLICY (DEV/STAGING)
# ===========================================

data "aws_iam_policy_document" "build_deploy_policy" {
  # ECR Full Access
  statement {
    sid    = "ECRFullAccess"
    effect = "Allow"
    actions = [
      "ecr:*"
    ]
    resources = ["*"]
  }

  # EKS Management
  statement {
    sid    = "EKSManagement"
    effect = "Allow"
    actions = [
      "eks:*"
    ]
    resources = ["*"]
    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/Environment"
      values   = ["prod"]
    }
  }

  # EC2 for EKS
  statement {
    sid    = "EC2ForEKS"
    effect = "Allow"
    actions = [
      "ec2:CreateSecurityGroup",
      "ec2:DeleteSecurityGroup",
      "ec2:AuthorizeSecurityGroupIngress",
      "ec2:AuthorizeSecurityGroupEgress",
      "ec2:RevokeSecurityGroupIngress",
      "ec2:RevokeSecurityGroupEgress",
      "ec2:CreateTags",
      "ec2:DeleteTags",
      "ec2:RunInstances",
      "ec2:TerminateInstances"
    ]
    resources = ["*"]
    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/Environment"
      values   = ["prod"]
    }
  }

  # RDS Management (non-prod)
  statement {
    sid    = "RDSManagement"
    effect = "Allow"
    actions = [
      "rds:*"
    ]
    resources = ["*"]
    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/Environment"
      values   = ["prod"]
    }
  }

  # ElastiCache Management (non-prod)
  statement {
    sid    = "ElastiCacheManagement"
    effect = "Allow"
    actions = [
      "elasticache:*"
    ]
    resources = ["*"]
    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/Environment"
      values   = ["prod"]
    }
  }

  # VPC Management
  statement {
    sid    = "VPCManagement"
    effect = "Allow"
    actions = [
      "ec2:CreateVpc",
      "ec2:DeleteVpc",
      "ec2:ModifyVpcAttribute",
      "ec2:CreateSubnet",
      "ec2:DeleteSubnet",
      "ec2:CreateRouteTable",
      "ec2:DeleteRouteTable",
      "ec2:CreateRoute",
      "ec2:DeleteRoute",
      "ec2:AssociateRouteTable",
      "ec2:DisassociateRouteTable",
      "ec2:CreateInternetGateway",
      "ec2:DeleteInternetGateway",
      "ec2:AttachInternetGateway",
      "ec2:DetachInternetGateway",
      "ec2:CreateNatGateway",
      "ec2:DeleteNatGateway",
      "ec2:AllocateAddress",
      "ec2:ReleaseAddress"
    ]
    resources = ["*"]
  }

  # Secrets Manager
  statement {
    sid    = "SecretsManagerAccess"
    effect = "Allow"
    actions = [
      "secretsmanager:CreateSecret",
      "secretsmanager:UpdateSecret",
      "secretsmanager:DeleteSecret",
      "secretsmanager:GetSecretValue",
      "secretsmanager:PutSecretValue",
      "secretsmanager:TagResource"
    ]
    resources = ["*"]
    condition {
      test     = "StringNotEquals"
      variable = "aws:ResourceTag/Environment"
      values   = ["prod"]
    }
  }

  # KMS for encryption
  statement {
    sid    = "KMSAccess"
    effect = "Allow"
    actions = [
      "kms:CreateKey",
      "kms:CreateAlias",
      "kms:DeleteAlias",
      "kms:Encrypt",
      "kms:Decrypt",
      "kms:GenerateDataKey*",
      "kms:DescribeKey",
      "kms:TagResource"
    ]
    resources = ["*"]
  }

  # CloudWatch Logs
  statement {
    sid    = "CloudWatchLogsAccess"
    effect = "Allow"
    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents",
      "logs:DeleteLogGroup",
      "logs:PutRetentionPolicy"
    ]
    resources = ["*"]
  }

  # SNS/SQS for messaging
  statement {
    sid    = "MessagingAccess"
    effect = "Allow"
    actions = [
      "sns:*",
      "sqs:*"
    ]
    resources = ["*"]
  }
}

# ===========================================
# PRODUCTION DEPLOY-ONLY POLICY
# ===========================================

data "aws_iam_policy_document" "production_deploy_policy" {
  # EKS Deploy Only (no delete)
  statement {
    sid    = "EKSDeployOnly"
    effect = "Allow"
    actions = [
      "eks:DescribeCluster",
      "eks:DescribeNodegroup",
      "eks:ListClusters",
      "eks:ListNodegroups",
      "eks:UpdateClusterConfig",
      "eks:UpdateNodegroupConfig"
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/Environment"
      values   = ["prod"]
    }
  }

  # ECR Read/Push (no delete)
  statement {
    sid    = "ECRPushOnly"
    effect = "Allow"
    actions = [
      "ecr:GetAuthorizationToken",
      "ecr:BatchCheckLayerAvailability",
      "ecr:GetDownloadUrlForLayer",
      "ecr:BatchGetImage",
      "ecr:PutImage",
      "ecr:InitiateLayerUpload",
      "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload"
    ]
    resources = ["*"]
  }

  # Secrets Manager Read Only
  statement {
    sid    = "SecretsManagerReadOnly"
    effect = "Allow"
    actions = [
      "secretsmanager:GetSecretValue",
      "secretsmanager:DescribeSecret"
    ]
    resources = ["*"]
    condition {
      test     = "StringEquals"
      variable = "aws:ResourceTag/Environment"
      values   = ["prod"]
    }
  }

  # Route53 for DNS cutover
  statement {
    sid    = "Route53Management"
    effect = "Allow"
    actions = [
      "route53:ChangeResourceRecordSets",
      "route53:GetHostedZone",
      "route53:ListResourceRecordSets",
      "route53:GetChange"
    ]
    resources = ["*"]
  }

  # CloudWatch for monitoring
  statement {
    sid    = "CloudWatchMonitoring"
    effect = "Allow"
    actions = [
      "cloudwatch:PutMetricData",
      "cloudwatch:GetMetricData",
      "cloudwatch:ListMetrics"
    ]
    resources = ["*"]
  }
}

# ===========================================
# IAM POLICIES
# ===========================================

resource "aws_iam_policy" "discovery" {
  name        = "ClaudeMigrationDiscoveryPolicy"
  description = "Read-only discovery policy for migration"
  policy      = data.aws_iam_policy_document.discovery_policy.json
}

resource "aws_iam_policy" "build_deploy" {
  name        = "ClaudeMigrationBuildDeployPolicy"
  description = "Build and deploy policy for dev/staging"
  policy      = data.aws_iam_policy_document.build_deploy_policy.json
}

resource "aws_iam_policy" "production_deploy" {
  name        = "ClaudeMigrationProductionDeployPolicy"
  description = "Production deploy-only policy"
  policy      = data.aws_iam_policy_document.production_deploy_policy.json
}

# ===========================================
# IAM ROLE
# ===========================================

resource "aws_iam_role" "claude_migration" {
  name               = "ClaudeMigrationRole"
  assume_role_policy = data.aws_iam_policy_document.claude_migration_assume_role.json

  tags = {
    Purpose = "Azure to AWS Migration"
    Phase   = "All"
  }
}

# Attach discovery policy (always available)
resource "aws_iam_role_policy_attachment" "discovery" {
  role       = aws_iam_role.claude_migration.name
  policy_arn = aws_iam_policy.discovery.arn
}

# Attach build/deploy based on phase
resource "aws_iam_role_policy_attachment" "build_deploy" {
  count      = var.enable_build_deploy ? 1 : 0
  role       = aws_iam_role.claude_migration.name
  policy_arn = aws_iam_policy.build_deploy.arn
}

# Attach production deploy based on phase
resource "aws_iam_role_policy_attachment" "production_deploy" {
  count      = var.enable_production_deploy ? 1 : 0
  role       = aws_iam_role.claude_migration.name
  policy_arn = aws_iam_policy.production_deploy.arn
}

# ===========================================
# GITHUB ACTIONS OIDC PROVIDER
# ===========================================

resource "aws_iam_openid_connect_provider" "github_actions" {
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]

  tags = {
    Purpose = "GitHub Actions OIDC"
  }
}

# ===========================================
# VARIABLES
# ===========================================

variable "automation_account_id" {
  description = "AWS Account ID for automation/CI"
  type        = string
  default     = ""
}

variable "external_id" {
  description = "External ID for cross-account assume role"
  type        = string
  default     = "RideFlowMigration2024"
}

variable "github_org" {
  description = "GitHub organization name"
  type        = string
  default     = "rideflow"
}

variable "github_repo" {
  description = "GitHub repository name"
  type        = string
  default     = "rideflow"
}

variable "enable_build_deploy" {
  description = "Enable build and deploy permissions"
  type        = bool
  default     = false
}

variable "enable_production_deploy" {
  description = "Enable production deploy permissions"
  type        = bool
  default     = false
}

# ===========================================
# OUTPUTS
# ===========================================

output "claude_migration_role_arn" {
  description = "ARN of the Claude Migration Role"
  value       = aws_iam_role.claude_migration.arn
}

output "github_oidc_provider_arn" {
  description = "ARN of the GitHub Actions OIDC Provider"
  value       = aws_iam_openid_connect_provider.github_actions.arn
}
