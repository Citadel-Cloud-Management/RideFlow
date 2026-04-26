# ===========================================
# RideFlow Compute Module (AWS EKS)
# ===========================================

# ===========================================
# KMS Key for EKS Secrets Encryption (AWS-001)
# ===========================================
resource "aws_kms_key" "eks_secrets" {
  description             = "KMS key for EKS secrets encryption"
  deletion_window_in_days = 7
  enable_key_rotation     = true

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "Enable IAM User Permissions"
        Effect = "Allow"
        Principal = {
          AWS = "arn:aws:iam::${data.aws_caller_identity.current.account_id}:root"
        }
        Action   = "kms:*"
        Resource = "*"
      },
      {
        Sid    = "Allow EKS to use the key"
        Effect = "Allow"
        Principal = {
          Service = "eks.amazonaws.com"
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
    Purpose = "EKS Secrets Encryption"
  })
}

resource "aws_kms_alias" "eks_secrets" {
  name          = "alias/${var.resource_prefix}-eks-secrets"
  target_key_id = aws_kms_key.eks_secrets.key_id
}

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# ===========================================
# IAM ROLES
# ===========================================
resource "aws_iam_role" "eks_cluster" {
  name = "${var.resource_prefix}-eks-cluster-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "eks.amazonaws.com"
      }
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy_attachment" "eks_cluster_policy" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSClusterPolicy"
  role       = aws_iam_role.eks_cluster.name
}

resource "aws_iam_role" "eks_nodes" {
  name = "${var.resource_prefix}-eks-node-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "ec2.amazonaws.com"
      }
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy_attachment" "eks_worker_node_policy" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy"
  role       = aws_iam_role.eks_nodes.name
}

resource "aws_iam_role_policy_attachment" "eks_cni_policy" {
  policy_arn = "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy"
  role       = aws_iam_role.eks_nodes.name
}

# Scoped ECR permissions - replaced broad AmazonEC2ContainerRegistryReadOnly
resource "aws_iam_policy" "eks_ecr_scoped" {
  name        = "${var.resource_prefix}-eks-ecr-scoped"
  description = "Scoped ECR permissions for EKS nodes"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "ECRAuthToken"
        Effect = "Allow"
        Action = [
          "ecr:GetAuthorizationToken"
        ]
        Resource = "*"
      },
      {
        Sid    = "ECRPullFromRideflowRepos"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:GetDownloadUrlForLayer",
          "ecr:BatchGetImage",
          "ecr:DescribeRepositories",
          "ecr:DescribeImages",
          "ecr:ListImages"
        ]
        # Scoped to rideflow repositories only
        Resource = [
          "arn:aws:ecr:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:repository/rideflow-*",
          "arn:aws:ecr:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:repository/rideflow/*"
        ]
      },
      {
        Sid    = "ECRPublicPull"
        Effect = "Allow"
        Action = [
          "ecr-public:GetAuthorizationToken",
          "ecr-public:BatchCheckLayerAvailability",
          "ecr-public:GetDownloadUrlForLayer",
          "ecr-public:BatchGetImage",
          "sts:GetServiceBearerToken"
        ]
        Resource = "*"
      }
    ]
  })

  tags = var.tags
}

resource "aws_iam_role_policy_attachment" "eks_container_registry" {
  policy_arn = aws_iam_policy.eks_ecr_scoped.arn
  role       = aws_iam_role.eks_nodes.name
}

# ===========================================
# EKS CLUSTER
# ===========================================
resource "aws_eks_cluster" "main" {
  name     = "${var.resource_prefix}-eks"
  role_arn = aws_iam_role.eks_cluster.arn
  version  = var.kubernetes_version

  vpc_config {
    subnet_ids              = var.private_subnet_ids
    endpoint_private_access = true
    endpoint_public_access  = true
    security_group_ids      = [var.eks_security_group_id]
  }

  # AWS-001: EKS secrets encryption using KMS
  encryption_config {
    provider {
      key_arn = aws_kms_key.eks_secrets.arn
    }
    resources = ["secrets"]
  }

  enabled_cluster_log_types = ["api", "audit", "authenticator", "controllerManager", "scheduler"]

  tags = var.tags

  depends_on = [
    aws_iam_role_policy_attachment.eks_cluster_policy,
    aws_kms_key.eks_secrets
  ]
}

# ===========================================
# Launch Template with IMDSv2 Requirement
# ===========================================
resource "aws_launch_template" "eks_nodes" {
  name_prefix = "${var.resource_prefix}-eks-nodes"
  description = "Launch template for EKS nodes with IMDSv2 requirement"

  # IMDSv2 requirement - prevents SSRF attacks
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"  # Require IMDSv2
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "enabled"
  }

  monitoring {
    enabled = true
  }

  tag_specifications {
    resource_type = "instance"
    tags = merge(var.tags, {
      Name   = "${var.resource_prefix}-eks-node"
      IMDSv2 = "required"
    })
  }

  tags = var.tags
}

resource "aws_launch_template" "eks_spot_nodes" {
  name_prefix = "${var.resource_prefix}-eks-spot-nodes"
  description = "Launch template for EKS spot nodes with IMDSv2 requirement"

  # IMDSv2 requirement - prevents SSRF attacks
  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"  # Require IMDSv2
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "enabled"
  }

  monitoring {
    enabled = true
  }

  tag_specifications {
    resource_type = "instance"
    tags = merge(var.tags, {
      Name     = "${var.resource_prefix}-eks-spot-node"
      NodeType = "spot"
      IMDSv2   = "required"
    })
  }

  tags = var.tags
}

# ===========================================
# EKS NODE GROUP
# ===========================================
resource "aws_eks_node_group" "main" {
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "${var.resource_prefix}-node-group"
  node_role_arn   = aws_iam_role.eks_nodes.arn
  subnet_ids      = var.private_subnet_ids
  instance_types  = var.eks_node_instance_types

  # Use launch template with IMDSv2 requirement
  launch_template {
    id      = aws_launch_template.eks_nodes.id
    version = aws_launch_template.eks_nodes.latest_version
  }

  scaling_config {
    desired_size = var.eks_desired_capacity
    max_size     = var.eks_max_size
    min_size     = var.eks_min_size
  }

  update_config {
    max_unavailable = 1
  }

  labels = {
    nodepool = "system"
    workload = "services"
  }

  tags = var.tags

  depends_on = [
    aws_iam_role_policy_attachment.eks_worker_node_policy,
    aws_iam_role_policy_attachment.eks_cni_policy,
    aws_iam_role_policy_attachment.eks_container_registry,
    aws_launch_template.eks_nodes
  ]
}

# ===========================================
# SPOT NODE GROUP (Cost Optimization)
# ===========================================
resource "aws_eks_node_group" "spot" {
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "${var.resource_prefix}-spot-node-group"
  node_role_arn   = aws_iam_role.eks_nodes.arn
  subnet_ids      = var.private_subnet_ids
  instance_types  = var.eks_node_instance_types
  capacity_type   = "SPOT"

  # Use launch template with IMDSv2 requirement
  launch_template {
    id      = aws_launch_template.eks_spot_nodes.id
    version = aws_launch_template.eks_spot_nodes.latest_version
  }

  scaling_config {
    desired_size = 0
    max_size     = 10
    min_size     = 0
  }

  labels = {
    nodepool = "spot"
  }

  taint {
    key    = "spot"
    value  = "true"
    effect = "NO_SCHEDULE"
  }

  tags = var.tags

  depends_on = [
    aws_iam_role_policy_attachment.eks_worker_node_policy,
    aws_iam_role_policy_attachment.eks_cni_policy,
    aws_iam_role_policy_attachment.eks_container_registry,
    aws_launch_template.eks_spot_nodes
  ]
}

# ===========================================
# EKS AUTH TOKEN
# ===========================================
data "aws_eks_cluster_auth" "main" {
  name = aws_eks_cluster.main.name
}
