# ===========================================
# Karpenter Configuration for EKS
# Dynamic, cost-optimized node provisioning
# ===========================================

# ===========================================
# IAM Permission Boundary for Karpenter (AWS-002)
# ===========================================

resource "aws_iam_policy" "karpenter_permission_boundary" {
  count       = var.enable_karpenter ? 1 : 0
  name        = "rideflow-karpenter-permission-boundary-${var.environment}"
  description = "Permission boundary for Karpenter to limit maximum privileges"

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "AllowEC2Actions"
        Effect = "Allow"
        Action = [
          "ec2:CreateLaunchTemplate",
          "ec2:CreateFleet",
          "ec2:RunInstances",
          "ec2:CreateTags",
          "ec2:TerminateInstances",
          "ec2:DeleteLaunchTemplate",
          "ec2:Describe*"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "aws:RequestedRegion" = data.aws_region.current.name
          }
        }
      },
      {
        Sid      = "AllowPassRoleToKarpenterNodes"
        Effect   = "Allow"
        Action   = "iam:PassRole"
        Resource = aws_iam_role.eks_nodes.arn
      },
      {
        Sid    = "AllowSSMParameterAccess"
        Effect = "Allow"
        Action = [
          "ssm:GetParameter"
        ]
        Resource = "arn:aws:ssm:${data.aws_region.current.name}:*:parameter/aws/service/*"
      },
      {
        Sid    = "AllowPricingAccess"
        Effect = "Allow"
        Action = [
          "pricing:GetProducts"
        ]
        Resource = "*"
      },
      {
        Sid    = "AllowSQSAccess"
        Effect = "Allow"
        Action = [
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:GetQueueUrl",
          "sqs:ReceiveMessage"
        ]
        Resource = "arn:aws:sqs:${data.aws_region.current.name}:${data.aws_caller_identity.current.account_id}:rideflow-karpenter-*"
      },
      {
        Sid    = "DenyPrivilegeEscalation"
        Effect = "Deny"
        Action = [
          "iam:CreateUser",
          "iam:CreateRole",
          "iam:CreatePolicy",
          "iam:AttachUserPolicy",
          "iam:AttachRolePolicy",
          "iam:PutUserPolicy",
          "iam:PutRolePolicy",
          "iam:AddUserToGroup",
          "iam:UpdateAssumeRolePolicy"
        ]
        Resource = "*"
      }
    ]
  })

  tags = var.tags
}

# ===========================================
# Karpenter IAM Role
# ===========================================

resource "aws_iam_role" "karpenter_controller" {
  count = var.enable_karpenter ? 1 : 0
  name  = "rideflow-karpenter-controller-${var.environment}"

  # AWS-002: Add permission boundary to limit maximum privileges
  permissions_boundary = aws_iam_policy.karpenter_permission_boundary[0].arn

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = aws_iam_openid_connect_provider.eks.arn
      }
      Condition = {
        StringEquals = {
          "${replace(aws_eks_cluster.main.identity[0].oidc[0].issuer, "https://", "")}:sub" = "system:serviceaccount:karpenter:karpenter"
          "${replace(aws_eks_cluster.main.identity[0].oidc[0].issuer, "https://", "")}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(var.tags, {
    CostCenter    = "rideflow-compute"
    CostOptimized = "true"
  })
}

resource "aws_iam_role_policy" "karpenter_controller" {
  count = var.enable_karpenter ? 1 : 0
  name  = "karpenter-controller-policy"
  role  = aws_iam_role.karpenter_controller[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "KarpenterEC2DescribePermissions"
        Effect = "Allow"
        Action = [
          "ec2:DescribeLaunchTemplates",
          "ec2:DescribeInstances",
          "ec2:DescribeSecurityGroups",
          "ec2:DescribeSubnets",
          "ec2:DescribeImages",
          "ec2:DescribeInstanceTypes",
          "ec2:DescribeInstanceTypeOfferings",
          "ec2:DescribeAvailabilityZones",
          "ec2:DescribeSpotPriceHistory"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "aws:RequestedRegion" = data.aws_region.current.name
          }
        }
      },
      {
        Sid    = "KarpenterEC2CreatePermissions"
        Effect = "Allow"
        Action = [
          "ec2:CreateLaunchTemplate",
          "ec2:CreateFleet",
          "ec2:RunInstances",
          "ec2:CreateTags"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "aws:RequestedRegion" = data.aws_region.current.name
          }
          StringLike = {
            "aws:RequestTag/kubernetes.io/cluster/${aws_eks_cluster.main.name}" = "owned"
          }
        }
      },
      {
        Sid    = "KarpenterEC2TerminatePermissions"
        Effect = "Allow"
        Action = [
          "ec2:TerminateInstances",
          "ec2:DeleteLaunchTemplate"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "aws:RequestedRegion" = data.aws_region.current.name
          }
          StringLike = {
            "aws:ResourceTag/kubernetes.io/cluster/${aws_eks_cluster.main.name}" = "owned"
          }
        }
      },
      {
        # AWS-002: iam:PassRole scoped to specific Karpenter node role ARN only
        Sid    = "KarpenterPassRole"
        Effect = "Allow"
        Action = "iam:PassRole"
        Resource = aws_iam_role.eks_nodes.arn
        Condition = {
          StringEquals = {
            "iam:PassedToService" = "ec2.amazonaws.com"
          }
        }
      },
      {
        Sid    = "KarpenterSSMPermissions"
        Effect = "Allow"
        Action = [
          "ssm:GetParameter"
        ]
        Resource = "arn:aws:ssm:${data.aws_region.current.name}:*:parameter/aws/service/*"
      },
      {
        Sid    = "KarpenterPricingPermissions"
        Effect = "Allow"
        Action = [
          "pricing:GetProducts"
        ]
        Resource = "*"
      },
      {
        Sid    = "KarpenterSQSPermissions"
        Effect = "Allow"
        Action = [
          "sqs:DeleteMessage",
          "sqs:GetQueueAttributes",
          "sqs:GetQueueUrl",
          "sqs:ReceiveMessage"
        ]
        Resource = aws_sqs_queue.karpenter_interruption[0].arn
      }
    ]
  })
}

# ===========================================
# Karpenter Node IAM Role (Instance Profile)
# ===========================================

resource "aws_iam_instance_profile" "karpenter" {
  count = var.enable_karpenter ? 1 : 0
  name  = "rideflow-karpenter-instance-profile-${var.environment}"
  role  = aws_iam_role.eks_nodes.name

  tags = var.tags
}

# ===========================================
# SQS Queue for Spot Interruption Handling
# ===========================================

resource "aws_sqs_queue" "karpenter_interruption" {
  count                     = var.enable_karpenter ? 1 : 0
  name                      = "rideflow-karpenter-interruption-${var.environment}"
  message_retention_seconds = 300
  sqs_managed_sse_enabled   = true

  tags = merge(var.tags, {
    Purpose = "karpenter-spot-interruption"
  })
}

resource "aws_sqs_queue_policy" "karpenter_interruption" {
  count     = var.enable_karpenter ? 1 : 0
  queue_url = aws_sqs_queue.karpenter_interruption[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "SpotInterruptionEvents"
        Effect = "Allow"
        Principal = {
          Service = ["events.amazonaws.com", "sqs.amazonaws.com"]
        }
        Action   = "sqs:SendMessage"
        Resource = aws_sqs_queue.karpenter_interruption[0].arn
      }
    ]
  })
}

# EventBridge rule for Spot interruption notifications
resource "aws_cloudwatch_event_rule" "spot_interruption" {
  count       = var.enable_karpenter ? 1 : 0
  name        = "rideflow-spot-interruption-${var.environment}"
  description = "Capture EC2 Spot Interruption warnings for Karpenter"

  event_pattern = jsonencode({
    source      = ["aws.ec2"]
    detail-type = ["EC2 Spot Instance Interruption Warning"]
  })

  tags = var.tags
}

resource "aws_cloudwatch_event_target" "spot_interruption" {
  count     = var.enable_karpenter ? 1 : 0
  rule      = aws_cloudwatch_event_rule.spot_interruption[0].name
  target_id = "KarpenterInterruptionQueue"
  arn       = aws_sqs_queue.karpenter_interruption[0].arn
}

# EventBridge rule for Instance state changes
resource "aws_cloudwatch_event_rule" "instance_state_change" {
  count       = var.enable_karpenter ? 1 : 0
  name        = "rideflow-instance-state-change-${var.environment}"
  description = "Capture EC2 instance state changes for Karpenter"

  event_pattern = jsonencode({
    source      = ["aws.ec2"]
    detail-type = ["EC2 Instance State-change Notification"]
  })

  tags = var.tags
}

resource "aws_cloudwatch_event_target" "instance_state_change" {
  count     = var.enable_karpenter ? 1 : 0
  rule      = aws_cloudwatch_event_rule.instance_state_change[0].name
  target_id = "KarpenterInterruptionQueue"
  arn       = aws_sqs_queue.karpenter_interruption[0].arn
}

# ===========================================
# Cluster Autoscaler IAM (Alternative to Karpenter)
# ===========================================

resource "aws_iam_role" "cluster_autoscaler" {
  count = var.enable_cluster_autoscaler ? 1 : 0
  name  = "rideflow-cluster-autoscaler-${var.environment}"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = aws_iam_openid_connect_provider.eks.arn
      }
      Condition = {
        StringEquals = {
          "${replace(aws_eks_cluster.main.identity[0].oidc[0].issuer, "https://", "")}:sub" = "system:serviceaccount:kube-system:cluster-autoscaler"
          "${replace(aws_eks_cluster.main.identity[0].oidc[0].issuer, "https://", "")}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy" "cluster_autoscaler" {
  count = var.enable_cluster_autoscaler ? 1 : 0
  name  = "cluster-autoscaler-policy"
  role  = aws_iam_role.cluster_autoscaler[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "autoscaling:DescribeAutoScalingGroups",
          "autoscaling:DescribeAutoScalingInstances",
          "autoscaling:DescribeLaunchConfigurations",
          "autoscaling:DescribeTags",
          "autoscaling:SetDesiredCapacity",
          "autoscaling:TerminateInstanceInAutoScalingGroup",
          "ec2:DescribeLaunchTemplateVersions",
          "ec2:DescribeInstanceTypes"
        ]
        Resource = "*"
      }
    ]
  })
}

# ===========================================
# Launch Templates with IMDSv2 for Cost-Optimized Nodes
# ===========================================

resource "aws_launch_template" "spot_cost_optimized" {
  count       = var.enable_spot_instances && !var.enable_karpenter ? 1 : 0
  name_prefix = "rideflow-spot-cost-optimized-${var.environment}"
  description = "Launch template for spot cost-optimized nodes with IMDSv2"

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
      Name          = "rideflow-spot-cost-optimized-${var.environment}"
      NodeType      = "spot"
      CostOptimized = "true"
      IMDSv2        = "required"
    })
  }

  tags = var.tags
}

resource "aws_launch_template" "graviton" {
  count       = var.enable_graviton_nodes ? 1 : 0
  name_prefix = "rideflow-graviton-${var.environment}"
  description = "Launch template for Graviton nodes with IMDSv2"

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
      Name          = "rideflow-graviton-${var.environment}"
      Architecture  = "arm64"
      CostOptimized = "true"
      IMDSv2        = "required"
    })
  }

  tags = var.tags
}

# ===========================================
# Cost-Optimized Node Groups
# ===========================================

# Spot node group for non-critical workloads (cost optimization)
resource "aws_eks_node_group" "spot_cost_optimized" {
  count           = var.enable_spot_instances && !var.enable_karpenter ? 1 : 0
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "rideflow-spot-cost-optimized-${var.environment}"
  node_role_arn   = aws_iam_role.eks_nodes.arn
  subnet_ids      = var.private_subnet_ids

  scaling_config {
    desired_size = var.spot_desired_capacity
    max_size     = var.spot_max_size
    min_size     = 0  # Scale to zero when not needed
  }

  # Use launch template with IMDSv2 requirement
  launch_template {
    id      = aws_launch_template.spot_cost_optimized[0].id
    version = aws_launch_template.spot_cost_optimized[0].latest_version
  }

  # Diverse instance types for better spot availability
  instance_types = var.spot_instance_types
  capacity_type  = "SPOT"

  update_config {
    max_unavailable_percentage = 50
  }

  labels = {
    Environment    = var.environment
    NodeType       = "spot"
    CostOptimized  = "true"
    WorkloadTier   = "non-critical"
  }

  taint {
    key    = "spot"
    value  = "true"
    effect = "PREFER_NO_SCHEDULE"
  }

  tags = merge(var.tags, {
    "k8s.io/cluster-autoscaler/enabled"                      = "true"
    "k8s.io/cluster-autoscaler/rideflow-eks-${var.environment}" = "owned"
    CostOptimized = "true"
    SpotInstance  = "true"
  })

  depends_on = [
    aws_iam_role_policy_attachment.eks_worker_node_policy,
    aws_iam_role_policy_attachment.eks_cni_policy,
    aws_iam_role_policy_attachment.eks_container_registry,
    aws_launch_template.spot_cost_optimized
  ]

  lifecycle {
    ignore_changes = [scaling_config[0].desired_size]
  }
}

# ARM64/Graviton node group for additional cost savings
resource "aws_eks_node_group" "graviton" {
  count           = var.enable_graviton_nodes ? 1 : 0
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "rideflow-graviton-${var.environment}"
  node_role_arn   = aws_iam_role.eks_nodes.arn
  subnet_ids      = var.private_subnet_ids

  scaling_config {
    desired_size = var.graviton_desired_capacity
    max_size     = var.graviton_max_size
    min_size     = 0
  }

  # Use launch template with IMDSv2 requirement
  launch_template {
    id      = aws_launch_template.graviton[0].id
    version = aws_launch_template.graviton[0].latest_version
  }

  # Graviton instances - up to 40% better price-performance
  instance_types = var.graviton_instance_types
  capacity_type  = var.graviton_use_spot ? "SPOT" : "ON_DEMAND"

  labels = {
    Environment   = var.environment
    NodeType      = var.graviton_use_spot ? "spot-graviton" : "graviton"
    CostOptimized = "true"
    Architecture  = "arm64"
  }

  taint {
    key    = "arch"
    value  = "arm64"
    effect = "NO_SCHEDULE"
  }

  tags = merge(var.tags, {
    "k8s.io/cluster-autoscaler/enabled"                      = "true"
    "k8s.io/cluster-autoscaler/rideflow-eks-${var.environment}" = "owned"
    CostOptimized   = "true"
    GravitonNode    = "true"
  })

  depends_on = [
    aws_iam_role_policy_attachment.eks_worker_node_policy,
    aws_iam_role_policy_attachment.eks_cni_policy,
    aws_iam_role_policy_attachment.eks_container_registry,
    aws_launch_template.graviton
  ]

  lifecycle {
    ignore_changes = [scaling_config[0].desired_size]
  }
}
