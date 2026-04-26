# ═══════════════════════════════════════════════════════════════════════════════
# RIDEFLOW ECS FARGATE INFRASTRUCTURE - DEV ENVIRONMENT
# ═══════════════════════════════════════════════════════════════════════════════

terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }

  backend "s3" {
    bucket         = "rideflow-terraform-state"
    key            = "ecs/dev/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "rideflow-terraform-locks"
    encrypt        = true
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "rideflow"
      Environment = "dev"
      ManagedBy   = "terraform"
      CostCenter  = "engineering"
    }
  }
}

# ─────────────────────────────────────────────────────────────────────────────
# VARIABLES
# ─────────────────────────────────────────────────────────────────────────────

variable "aws_region" {
  default = "us-east-1"
}

variable "environment" {
  default = "dev"
}

variable "vpc_id" {
  description = "VPC ID for the ECS cluster"
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnet IDs for ECS tasks"
  type        = list(string)
}

variable "public_subnet_ids" {
  description = "Public subnet IDs for ALB"
  type        = list(string)
}

variable "certificate_arn" {
  description = "ACM certificate ARN for HTTPS"
  type        = string
}

# ─────────────────────────────────────────────────────────────────────────────
# LOCAL VALUES
# ─────────────────────────────────────────────────────────────────────────────

locals {
  name_prefix = "rideflow"
  ecr_registry = "992382449461.dkr.ecr.us-east-1.amazonaws.com"

  services = {
    "user-service"           = { port = 3002, cpu = 256, memory = 512, path = "/api/v1/users/*" }
    "driver-service"         = { port = 3003, cpu = 256, memory = 512, path = "/api/v1/drivers/*" }
    "payment-service"        = { port = 3005, cpu = 512, memory = 1024, path = "/api/v1/payments/*" }
    "matching-service"       = { port = 3006, cpu = 512, memory = 1024, path = "/api/v1/rides/*" }
    "notification-service"   = { port = 3004, cpu = 256, memory = 512, path = "/api/v1/notifications/*" }
    "maps-service"           = { port = 3009, cpu = 512, memory = 1024, path = "/api/v1/maps/*" }
    "analytics-service"      = { port = 3010, cpu = 256, memory = 512, path = "/api/v1/analytics/*" }
    "pricing-service"        = { port = 3011, cpu = 256, memory = 512, path = "/api/v1/pricing/*" }
    "loyalty-service"        = { port = 3012, cpu = 256, memory = 512, path = "/api/v1/loyalty/*" }
    "pooling-service"        = { port = 3013, cpu = 256, memory = 512, path = "/api/v1/pooling/*" }
    "subscription-service"   = { port = 3014, cpu = 256, memory = 512, path = "/api/v1/subscriptions/*" }
    "ai-service"             = { port = 3015, cpu = 512, memory = 1024, path = "/api/v1/ai/*" }
    "sustainability-service" = { port = 3016, cpu = 256, memory = 512, path = "/api/v1/sustainability/*" }
    "safety-service"         = { port = 3017, cpu = 512, memory = 1024, path = "/api/v1/safety/*" }
    "admin-service"          = { port = 3001, cpu = 256, memory = 512, path = "/api/v1/admin/*" }
    "negotiation-service"    = { port = 3007, cpu = 256, memory = 512, path = "/api/v1/negotiations/*" }
    "driver-finance-service" = { port = 3008, cpu = 256, memory = 512, path = "/api/v1/finance/*" }
  }

  common_tags = {
    Project     = "rideflow"
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# ─────────────────────────────────────────────────────────────────────────────
# ECS CLUSTER
# ─────────────────────────────────────────────────────────────────────────────

module "ecs_cluster" {
  source = "../../modules/ecs-cluster"

  name_prefix               = local.name_prefix
  environment               = var.environment
  vpc_id                    = var.vpc_id
  enable_container_insights = true
  fargate_base_count        = 0
  fargate_weight            = 1
  fargate_spot_weight       = 4  # 80% Spot for dev
  log_retention_days        = 7
  alb_security_group_id     = module.alb.security_group_id
  enable_alarms             = false  # Disable alarms for dev

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────
# APPLICATION LOAD BALANCER
# ─────────────────────────────────────────────────────────────────────────────

module "alb" {
  source = "../../modules/alb"

  name_prefix        = local.name_prefix
  environment        = var.environment
  vpc_id             = var.vpc_id
  public_subnet_ids  = var.public_subnet_ids
  certificate_arn    = var.certificate_arn
  log_retention_days = 7

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────
# IAM ROLES
# ─────────────────────────────────────────────────────────────────────────────

resource "aws_iam_role" "task_execution" {
  name = "${local.name_prefix}-task-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "ecs-tasks.amazonaws.com"
      }
    }]
  })

  tags = local.common_tags
}

resource "aws_iam_role_policy_attachment" "task_execution" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy" "task_execution_secrets" {
  name = "secrets-access"
  role = aws_iam_role.task_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "secretsmanager:GetSecretValue",
          "ssm:GetParameters",
          "ssm:GetParameter"
        ]
        Resource = [
          "arn:aws:secretsmanager:${var.aws_region}:*:secret:rideflow/*",
          "arn:aws:ssm:${var.aws_region}:*:parameter/rideflow/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup"
        ]
        Resource = "*"
      }
    ]
  })
}

resource "aws_iam_role" "task" {
  name = "${local.name_prefix}-task-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "ecs-tasks.amazonaws.com"
      }
    }]
  })

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────
# ECS SERVICES
# ─────────────────────────────────────────────────────────────────────────────

module "ecs_services" {
  source   = "../../modules/ecs-service"
  for_each = local.services

  service_name   = each.key
  environment    = var.environment
  cluster_id     = module.ecs_cluster.cluster_id
  cluster_name   = module.ecs_cluster.cluster_name
  vpc_id         = var.vpc_id
  subnet_ids     = var.private_subnet_ids
  security_group_ids = [module.ecs_cluster.ecs_tasks_security_group_id]

  ecr_repository_url = "${local.ecr_registry}/rideflow/${each.key}"
  image_tag          = "v1.5.1"
  container_port     = each.value.port
  cpu                = each.value.cpu
  memory             = each.value.memory

  execution_role_arn = aws_iam_role.task_execution.arn
  task_role_arn      = aws_iam_role.task.arn
  aws_region         = var.aws_region

  # Service discovery
  enable_service_discovery       = true
  service_discovery_namespace_id = module.ecs_cluster.service_discovery_namespace_id

  # Load balancer
  alb_listener_arn       = module.alb.https_listener_arn
  listener_rule_priority = 100 + index(keys(local.services), each.key)
  path_patterns          = [each.value.path]

  # Auto scaling (minimal for dev)
  enable_autoscaling = true
  desired_count      = 1
  min_capacity       = 1
  max_capacity       = 3

  # Cost optimization for dev
  fargate_base        = 0
  fargate_weight      = 1
  fargate_spot_weight = 4

  log_retention_days = 7
  enable_alarms      = false

  environment_variables = {
    NODE_ENV     = var.environment
    SERVICE_NAME = each.key
    PORT         = tostring(each.value.port)
  }

  tags = local.common_tags
}

# ─────────────────────────────────────────────────────────────────────────────
# OUTPUTS
# ─────────────────────────────────────────────────────────────────────────────

output "cluster_name" {
  value = module.ecs_cluster.cluster_name
}

output "cluster_arn" {
  value = module.ecs_cluster.cluster_arn
}

output "alb_dns_name" {
  value = module.alb.alb_dns_name
}

output "service_discovery_namespace" {
  value = module.ecs_cluster.service_discovery_namespace_name
}
