# ===========================================
# Karpenter Module
# Node autoscaling with NodePool and EC2NodeClass CRDs
# ===========================================

terraform {
  required_version = ">= 1.5"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
    helm = {
      source  = "hashicorp/helm"
      version = ">= 2.12"
    }
    kubernetes = {
      source  = "hashicorp/kubernetes"
      version = ">= 2.25"
    }
  }
}

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}
data "aws_partition" "current" {}

locals {
  account_id = data.aws_caller_identity.current.account_id
  region     = data.aws_region.current.name
  partition  = data.aws_partition.current.partition

  default_tags = merge(var.tags, {
    Module      = "karpenter"
    Environment = var.environment
    ManagedBy   = "terraform"
  })

  oidc_provider = var.eks_oidc_provider
}

# ===========================================
# Karpenter Controller IRSA Role
# ===========================================

resource "aws_iam_role" "karpenter_controller" {
  name = "${var.resource_prefix}-${var.environment}-karpenter-controller"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRoleWithWebIdentity"
      Effect = "Allow"
      Principal = {
        Federated = var.eks_oidc_provider_arn
      }
      Condition = {
        StringEquals = {
          "${local.oidc_provider}:sub" = "system:serviceaccount:${var.karpenter_namespace}:karpenter"
          "${local.oidc_provider}:aud" = "sts.amazonaws.com"
        }
      }
    }]
  })

  tags = merge(local.default_tags, { Component = "karpenter-controller" })
}

resource "aws_iam_role_policy" "karpenter_controller" {
  name = "${var.resource_prefix}-karpenter-controller-policy"
  role = aws_iam_role.karpenter_controller.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EC2NodeManagement"
        Effect = "Allow"
        Action = [
          "ec2:CreateFleet",
          "ec2:CreateLaunchTemplate",
          "ec2:CreateTags",
          "ec2:DeleteLaunchTemplate",
          "ec2:RunInstances",
          "ec2:TerminateInstances",
          "ec2:DescribeAvailabilityZones",
          "ec2:DescribeImages",
          "ec2:DescribeInstances",
          "ec2:DescribeInstanceTypeOfferings",
          "ec2:DescribeInstanceTypes",
          "ec2:DescribeLaunchTemplates",
          "ec2:DescribeSecurityGroups",
          "ec2:DescribeSubnets",
          "ec2:DescribeSpotPriceHistory"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "aws:RequestedRegion" = local.region
          }
        }
      },
      {
        Sid    = "EC2TagScoping"
        Effect = "Allow"
        Action = [
          "ec2:RunInstances",
          "ec2:CreateFleet",
          "ec2:CreateLaunchTemplate"
        ]
        Resource = [
          "arn:${local.partition}:ec2:${local.region}:${local.account_id}:launch-template/*",
          "arn:${local.partition}:ec2:${local.region}:${local.account_id}:fleet/*"
        ]
        Condition = {
          StringEquals = {
            "aws:RequestTag/karpenter.sh/managed-by" = var.eks_cluster_name
          }
        }
      },
      {
        Sid    = "EC2TerminateScoping"
        Effect = "Allow"
        Action = [
          "ec2:TerminateInstances"
        ]
        Resource = "arn:${local.partition}:ec2:${local.region}:${local.account_id}:instance/*"
        Condition = {
          StringEquals = {
            "ec2:ResourceTag/karpenter.sh/managed-by" = var.eks_cluster_name
          }
        }
      },
      {
        Sid    = "PassRoleToNodes"
        Effect = "Allow"
        Action = [
          "iam:PassRole"
        ]
        Resource = var.eks_node_role_arn
      },
      {
        Sid    = "InstanceProfile"
        Effect = "Allow"
        Action = [
          "iam:CreateInstanceProfile",
          "iam:DeleteInstanceProfile",
          "iam:GetInstanceProfile",
          "iam:AddRoleToInstanceProfile",
          "iam:RemoveRoleFromInstanceProfile",
          "iam:TagInstanceProfile"
        ]
        Resource = "arn:${local.partition}:iam::${local.account_id}:instance-profile/${var.resource_prefix}-${var.environment}-karpenter-*"
      },
      {
        Sid    = "EKSAccess"
        Effect = "Allow"
        Action = [
          "eks:DescribeCluster"
        ]
        Resource = "arn:${local.partition}:eks:${local.region}:${local.account_id}:cluster/${var.eks_cluster_name}"
      },
      {
        Sid    = "SSMGetAMI"
        Effect = "Allow"
        Action = [
          "ssm:GetParameter"
        ]
        Resource = "arn:${local.partition}:ssm:${local.region}::parameter/aws/service/eks/optimized-ami/*"
      },
      {
        Sid    = "PricingRead"
        Effect = "Allow"
        Action = [
          "pricing:GetProducts"
        ]
        Resource = "*"
      }
    ]
  })
}

# ===========================================
# SQS Queue for Spot Interruption Handling
# ===========================================

resource "aws_sqs_queue" "karpenter_interruption" {
  count                     = var.enable_interruption_handling ? 1 : 0
  name                      = "${var.resource_prefix}-${var.environment}-karpenter-interruption"
  message_retention_seconds = 300
  sqs_managed_sse_enabled   = true

  tags = merge(local.default_tags, { Component = "karpenter-interruption" })
}

resource "aws_sqs_queue_policy" "karpenter_interruption" {
  count     = var.enable_interruption_handling ? 1 : 0
  queue_url = aws_sqs_queue.karpenter_interruption[0].url

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "EC2InterruptionEvents"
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

# SQS permissions for the Karpenter controller
resource "aws_iam_role_policy" "karpenter_sqs" {
  count = var.enable_interruption_handling ? 1 : 0
  name  = "${var.resource_prefix}-karpenter-sqs-policy"
  role  = aws_iam_role.karpenter_controller.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid    = "SQSInterruptionQueue"
      Effect = "Allow"
      Action = [
        "sqs:DeleteMessage",
        "sqs:GetQueueUrl",
        "sqs:ReceiveMessage",
        "sqs:GetQueueAttributes"
      ]
      Resource = aws_sqs_queue.karpenter_interruption[0].arn
    }]
  })
}

# EventBridge rules for spot interruption, rebalance, health, and state change
resource "aws_cloudwatch_event_rule" "spot_interruption" {
  count       = var.enable_interruption_handling ? 1 : 0
  name        = "${var.resource_prefix}-${var.environment}-karpenter-spot-interruption"
  description = "Spot instance interruption warning for Karpenter"

  event_pattern = jsonencode({
    source      = ["aws.ec2"]
    detail-type = ["EC2 Spot Instance Interruption Warning"]
  })

  tags = local.default_tags
}

resource "aws_cloudwatch_event_target" "spot_interruption" {
  count     = var.enable_interruption_handling ? 1 : 0
  rule      = aws_cloudwatch_event_rule.spot_interruption[0].name
  target_id = "karpenter"
  arn       = aws_sqs_queue.karpenter_interruption[0].arn
}

resource "aws_cloudwatch_event_rule" "rebalance" {
  count       = var.enable_interruption_handling ? 1 : 0
  name        = "${var.resource_prefix}-${var.environment}-karpenter-rebalance"
  description = "EC2 instance rebalance recommendation for Karpenter"

  event_pattern = jsonencode({
    source      = ["aws.ec2"]
    detail-type = ["EC2 Instance Rebalance Recommendation"]
  })

  tags = local.default_tags
}

resource "aws_cloudwatch_event_target" "rebalance" {
  count     = var.enable_interruption_handling ? 1 : 0
  rule      = aws_cloudwatch_event_rule.rebalance[0].name
  target_id = "karpenter"
  arn       = aws_sqs_queue.karpenter_interruption[0].arn
}

resource "aws_cloudwatch_event_rule" "instance_state_change" {
  count       = var.enable_interruption_handling ? 1 : 0
  name        = "${var.resource_prefix}-${var.environment}-karpenter-state-change"
  description = "EC2 instance state change for Karpenter"

  event_pattern = jsonencode({
    source      = ["aws.ec2"]
    detail-type = ["EC2 Instance State-change Notification"]
  })

  tags = local.default_tags
}

resource "aws_cloudwatch_event_target" "instance_state_change" {
  count     = var.enable_interruption_handling ? 1 : 0
  rule      = aws_cloudwatch_event_rule.instance_state_change[0].name
  target_id = "karpenter"
  arn       = aws_sqs_queue.karpenter_interruption[0].arn
}

resource "aws_cloudwatch_event_rule" "scheduled_change" {
  count       = var.enable_interruption_handling ? 1 : 0
  name        = "${var.resource_prefix}-${var.environment}-karpenter-health"
  description = "AWS Health events for Karpenter"

  event_pattern = jsonencode({
    source      = ["aws.health"]
    detail-type = ["AWS Health Event"]
  })

  tags = local.default_tags
}

resource "aws_cloudwatch_event_target" "scheduled_change" {
  count     = var.enable_interruption_handling ? 1 : 0
  rule      = aws_cloudwatch_event_rule.scheduled_change[0].name
  target_id = "karpenter"
  arn       = aws_sqs_queue.karpenter_interruption[0].arn
}

# ===========================================
# Karpenter Helm Release
# ===========================================

resource "helm_release" "karpenter" {
  name             = "karpenter"
  namespace        = var.karpenter_namespace
  create_namespace = false
  repository       = "oci://public.ecr.aws/karpenter"
  chart            = "karpenter"
  version          = var.karpenter_chart_version
  wait             = true

  set {
    name  = "settings.clusterName"
    value = var.eks_cluster_name
  }

  set {
    name  = "settings.clusterEndpoint"
    value = var.eks_cluster_endpoint
  }

  set {
    name  = "serviceAccount.create"
    value = "true"
  }

  set {
    name  = "serviceAccount.name"
    value = "karpenter"
  }

  set {
    name  = "serviceAccount.annotations.eks\\.amazonaws\\.com/role-arn"
    value = aws_iam_role.karpenter_controller.arn
  }

  set {
    name  = "replicas"
    value = "2"
  }

  set {
    name  = "controller.resources.requests.cpu"
    value = "200m"
  }

  set {
    name  = "controller.resources.requests.memory"
    value = "256Mi"
  }

  set {
    name  = "controller.resources.limits.cpu"
    value = "1"
  }

  set {
    name  = "controller.resources.limits.memory"
    value = "512Mi"
  }

  dynamic "set" {
    for_each = var.enable_interruption_handling ? [1] : []
    content {
      name  = "settings.interruptionQueue"
      value = aws_sqs_queue.karpenter_interruption[0].name
    }
  }

  depends_on = [
    aws_iam_role_policy.karpenter_controller,
    aws_iam_role_policy.karpenter_sqs,
  ]
}

# ===========================================
# EC2NodeClass — AMI, storage, networking config
# ===========================================

resource "kubernetes_manifest" "ec2_node_class_default" {
  manifest = {
    apiVersion = "karpenter.k8s.aws/v1"
    kind       = "EC2NodeClass"
    metadata = {
      name = "${var.resource_prefix}-default"
    }
    spec = {
      role    = split("/", var.eks_node_role_arn)[1]
      amiSelectorTerms = [{
        alias = "${var.ami_family}@latest"
      }]
      subnetSelectorTerms = [{
        tags = {
          "karpenter.sh/discovery" = var.eks_cluster_name
        }
      }]
      securityGroupSelectorTerms = [{
        tags = {
          "karpenter.sh/discovery" = var.eks_cluster_name
        }
      }]
      blockDeviceMappings = [{
        deviceName = "/dev/xvda"
        ebs = {
          volumeSize = "${var.volume_size_gi}Gi"
          volumeType = var.volume_type
          iops       = var.volume_iops
          throughput  = var.volume_throughput
          encrypted  = true
        }
      }]
      tags = merge(local.default_tags, {
        "karpenter.sh/managed-by" = var.eks_cluster_name
      })
    }
  }

  depends_on = [helm_release.karpenter]
}

# ===========================================
# NodePool — Default provisioner
# On-demand + spot, consolidation enabled
# ===========================================

resource "kubernetes_manifest" "node_pool_default" {
  manifest = {
    apiVersion = "karpenter.sh/v1"
    kind       = "NodePool"
    metadata = {
      name = "${var.resource_prefix}-default"
    }
    spec = {
      template = {
        metadata = {
          labels = {
            "rideflow.io/environment" = var.environment
            "rideflow.io/nodepool"    = "default"
          }
        }
        spec = {
          nodeClassRef = {
            group = "karpenter.k8s.aws"
            kind  = "EC2NodeClass"
            name  = "${var.resource_prefix}-default"
          }
          requirements = [
            {
              key      = "kubernetes.io/arch"
              operator = "In"
              values   = var.default_architectures
            },
            {
              key      = "karpenter.sh/capacity-type"
              operator = "In"
              values   = var.default_capacity_types
            },
            {
              key      = "node.kubernetes.io/instance-type"
              operator = "In"
              values   = var.default_instance_types
            },
            {
              key      = "karpenter.k8s.aws/instance-category"
              operator = "In"
              values   = ["m", "c"]
            },
            {
              key      = "karpenter.k8s.aws/instance-generation"
              operator = "Gt"
              values   = ["4"]
            }
          ]
          expireAfter = var.expire_after
        }
      }
      limits = {
        cpu    = "${var.cpu_limit}"
        memory = "${var.memory_limit_gi}Gi"
      }
      disruption = {
        consolidationPolicy = "WhenEmptyOrUnderutilized"
        consolidateAfter    = var.consolidate_after
      }
      weight = 50
    }
  }

  depends_on = [kubernetes_manifest.ec2_node_class_default]
}
