# ECS Fargate Target Architecture

**Document Version:** 1.0
**Last Updated:** 2026-01-08
**Status:** Approved for Implementation

---

## Architecture Overview

```
                                    ┌─────────────────────────────────────────────────────────────┐
                                    │                     AWS Cloud (us-east-1)                   │
                                    │  ┌───────────────────────────────────────────────────────┐  │
                                    │  │                        VPC                             │  │
                                    │  │                   10.0.0.0/16                          │  │
                                    │  │                                                        │  │
                        Internet    │  │   ┌─────────────┐    ┌─────────────┐                  │  │
                           │        │  │   │ Public      │    │ Public      │                  │  │
                           ▼        │  │   │ Subnet A    │    │ Subnet B    │                  │  │
                    ┌──────────┐    │  │   │ 10.0.1.0/24 │    │ 10.0.2.0/24 │                  │  │
                    │   ALB    │────┼──┼──►│             │    │             │                  │  │
                    │          │    │  │   │ ┌─────────┐ │    │ ┌─────────┐ │                  │  │
                    └──────────┘    │  │   │ │NAT GW A │ │    │ │NAT GW B │ │                  │  │
                                    │  │   │ └────┬────┘ │    │ └────┬────┘ │                  │  │
                                    │  │   └──────┼──────┘    └──────┼──────┘                  │  │
                                    │  │          │                  │                          │  │
                                    │  │   ┌──────▼──────┐    ┌──────▼──────┐                  │  │
                                    │  │   │ Private     │    │ Private     │                  │  │
                                    │  │   │ Subnet A    │    │ Subnet B    │                  │  │
                                    │  │   │ 10.0.10.0/24│    │ 10.0.11.0/24│                  │  │
                                    │  │   │             │    │             │                  │  │
                                    │  │   │ ┌─────────────────────────────────────────────┐   │  │
                                    │  │   │ │           ECS Cluster (Fargate)             │   │  │
                                    │  │   │ │                                             │   │  │
                                    │  │   │ │  ┌─────────┐ ┌─────────┐ ┌─────────┐       │   │  │
                                    │  │   │ │  │ user-   │ │ driver- │ │ payment-│ ...   │   │  │
                                    │  │   │ │  │ service │ │ service │ │ service │       │   │  │
                                    │  │   │ │  └─────────┘ └─────────┘ └─────────┘       │   │  │
                                    │  │   │ │                                             │   │  │
                                    │  │   │ └─────────────────────────────────────────────┘   │  │
                                    │  │   │             │    │             │                  │  │
                                    │  │   └─────────────┘    └─────────────┘                  │  │
                                    │  │                                                        │  │
                                    │  └───────────────────────────────────────────────────────┘  │
                                    │                                                              │
                                    │  ┌────────────┐ ┌────────────┐ ┌────────────┐              │
                                    │  │    ECR     │ │ Secrets    │ │    SSM     │              │
                                    │  │  Registry  │ │  Manager   │ │ Parameters │              │
                                    │  └────────────┘ └────────────┘ └────────────┘              │
                                    └─────────────────────────────────────────────────────────────┘
```

---

## ECS Cluster Design

### Cluster Configuration

```hcl
resource "aws_ecs_cluster" "rideflow" {
  name = "rideflow-${var.environment}"

  setting {
    name  = "containerInsights"
    value = "enabled"
  }

  configuration {
    execute_command_configuration {
      logging = "OVERRIDE"
      log_configuration {
        cloud_watch_log_group_name = "/ecs/rideflow-${var.environment}/execute-command"
      }
    }
  }

  tags = local.common_tags
}

resource "aws_ecs_cluster_capacity_providers" "rideflow" {
  cluster_name = aws_ecs_cluster.rideflow.name

  capacity_providers = ["FARGATE", "FARGATE_SPOT"]

  default_capacity_provider_strategy {
    base              = 1
    weight            = 1
    capacity_provider = "FARGATE"
  }

  default_capacity_provider_strategy {
    weight            = 3
    capacity_provider = "FARGATE_SPOT"
  }
}
```

### Capacity Provider Strategy

| Environment | Fargate | Fargate Spot | Notes |
|-------------|---------|--------------|-------|
| Production | 25% | 75% | Cost optimization with resilience |
| Staging | 10% | 90% | Maximum cost savings |
| Development | 0% | 100% | All Spot for dev |

---

## Service Architecture

### Service Definitions

Each microservice runs as an ECS Service with the following configuration:

```hcl
resource "aws_ecs_service" "service" {
  name            = var.service_name
  cluster         = var.cluster_id
  task_definition = aws_ecs_task_definition.service.arn
  desired_count   = var.desired_count
  launch_type     = "FARGATE"

  network_configuration {
    subnets          = var.private_subnet_ids
    security_groups  = [aws_security_group.service.id]
    assign_public_ip = false
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.service.arn
    container_name   = var.service_name
    container_port   = var.container_port
  }

  deployment_configuration {
    maximum_percent         = 200
    minimum_healthy_percent = 100
  }

  deployment_circuit_breaker {
    enable   = true
    rollback = true
  }

  service_registries {
    registry_arn = aws_service_discovery_service.service.arn
  }

  propagate_tags = "SERVICE"

  lifecycle {
    ignore_changes = [desired_count]
  }
}
```

### Task Definition Template

```hcl
resource "aws_ecs_task_definition" "service" {
  family                   = "${var.service_name}-${var.environment}"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = var.cpu
  memory                   = var.memory
  execution_role_arn       = aws_iam_role.task_execution.arn
  task_role_arn            = aws_iam_role.task.arn

  container_definitions = jsonencode([
    {
      name      = var.service_name
      image     = "${var.ecr_repository_url}:${var.image_tag}"
      essential = true

      portMappings = [
        {
          containerPort = var.container_port
          protocol      = "tcp"
        }
      ]

      environment = var.environment_variables

      secrets = [
        for secret in var.secrets : {
          name      = secret.name
          valueFrom = secret.arn
        }
      ]

      logConfiguration = {
        logDriver = "awslogs"
        options = {
          "awslogs-group"         = "/ecs/${var.service_name}"
          "awslogs-region"        = var.aws_region
          "awslogs-stream-prefix" = "ecs"
        }
      }

      healthCheck = {
        command     = ["CMD-SHELL", "wget -q --spider http://localhost:${var.container_port}/health || exit 1"]
        interval    = 30
        timeout     = 5
        retries     = 3
        startPeriod = 60
      }
    }
  ])

  tags = local.common_tags
}
```

---

## Service-to-Service Communication

### Service Discovery (Cloud Map)

```hcl
resource "aws_service_discovery_private_dns_namespace" "rideflow" {
  name        = "rideflow.local"
  description = "RideFlow service discovery namespace"
  vpc         = var.vpc_id
}

resource "aws_service_discovery_service" "service" {
  name = var.service_name

  dns_config {
    namespace_id = aws_service_discovery_private_dns_namespace.rideflow.id

    dns_records {
      ttl  = 10
      type = "A"
    }

    routing_policy = "MULTIVALUE"
  }

  health_check_custom_config {
    failure_threshold = 1
  }
}
```

### Service DNS Names

| Service | DNS Name | Port |
|---------|----------|------|
| user-service | user-service.rideflow.local | 3002 |
| driver-service | driver-service.rideflow.local | 3003 |
| payment-service | payment-service.rideflow.local | 3005 |
| matching-service | matching-service.rideflow.local | 3006 |
| notification-service | notification-service.rideflow.local | 3004 |
| maps-service | maps-service.rideflow.local | 3009 |
| analytics-service | analytics-service.rideflow.local | 3010 |
| pricing-service | pricing-service.rideflow.local | 3011 |
| loyalty-service | loyalty-service.rideflow.local | 3012 |
| pooling-service | pooling-service.rideflow.local | 3013 |
| subscription-service | subscription-service.rideflow.local | 3014 |
| ai-service | ai-service.rideflow.local | 3015 |
| sustainability-service | sustainability-service.rideflow.local | 3016 |
| safety-service | safety-service.rideflow.local | 3017 |
| admin-service | admin-service.rideflow.local | 3001 |
| negotiation-service | negotiation-service.rideflow.local | 3007 |
| driver-finance-service | driver-finance-service.rideflow.local | 3008 |

---

## Load Balancer Architecture

### ALB Configuration

```hcl
resource "aws_lb" "main" {
  name               = "rideflow-${var.environment}-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = var.public_subnet_ids

  enable_deletion_protection = var.environment == "prod"

  access_logs {
    bucket  = aws_s3_bucket.alb_logs.id
    prefix  = "alb"
    enabled = true
  }

  tags = local.common_tags
}

resource "aws_lb_listener" "https" {
  load_balancer_arn = aws_lb.main.arn
  port              = "443"
  protocol          = "HTTPS"
  ssl_policy        = "ELBSecurityPolicy-TLS13-1-2-2021-06"
  certificate_arn   = var.acm_certificate_arn

  default_action {
    type = "fixed-response"
    fixed_response {
      content_type = "application/json"
      message_body = "{\"error\": \"Not Found\"}"
      status_code  = "404"
    }
  }
}
```

### Routing Rules

| Path Pattern | Service | Priority |
|--------------|---------|----------|
| /api/v1/users/* | user-service | 100 |
| /api/v1/drivers/* | driver-service | 110 |
| /api/v1/payments/* | payment-service | 120 |
| /api/v1/rides/* | matching-service | 130 |
| /api/v1/notifications/* | notification-service | 140 |
| /api/v1/maps/* | maps-service | 150 |
| /api/v1/analytics/* | analytics-service | 160 |
| /api/v1/pricing/* | pricing-service | 170 |
| /api/v1/loyalty/* | loyalty-service | 180 |
| /api/v1/pooling/* | pooling-service | 190 |
| /api/v1/subscriptions/* | subscription-service | 200 |
| /api/v1/ai/* | ai-service | 210 |
| /api/v1/sustainability/* | sustainability-service | 220 |
| /api/v1/safety/* | safety-service | 230 |
| /api/v1/admin/* | admin-service | 240 |
| /api/v1/negotiations/* | negotiation-service | 250 |
| /api/v1/finance/* | driver-finance-service | 260 |

---

## Resource Sizing

### Fargate Task Sizes

| Service Type | vCPU | Memory | Services |
|--------------|------|--------|----------|
| Micro | 0.25 | 512 MB | admin, analytics, sustainability, loyalty |
| Small | 0.5 | 1 GB | user, driver, notification, pricing, pooling, subscription |
| Medium | 1.0 | 2 GB | payment, matching, maps, ai, safety |
| Large | 2.0 | 4 GB | driver-finance, negotiation (if needed) |

### Mapping to Original K8s Resources

| K8s Resource | ECS Fargate Equivalent |
|--------------|------------------------|
| 100m CPU / 256Mi | 0.25 vCPU / 512 MB |
| 250m CPU / 512Mi | 0.5 vCPU / 1 GB |
| 500m CPU / 1Gi | 1.0 vCPU / 2 GB |
| 1000m CPU / 2Gi | 2.0 vCPU / 4 GB |

---

## Security Architecture

### Security Groups

```hcl
# ALB Security Group
resource "aws_security_group" "alb" {
  name        = "rideflow-alb-sg"
  description = "Security group for ALB"
  vpc_id      = var.vpc_id

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

# Service Security Group
resource "aws_security_group" "ecs_service" {
  name        = "rideflow-ecs-service-sg"
  description = "Security group for ECS services"
  vpc_id      = var.vpc_id

  ingress {
    from_port       = 0
    to_port         = 65535
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
  }

  # Allow service-to-service communication
  ingress {
    from_port = 0
    to_port   = 65535
    protocol  = "tcp"
    self      = true
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}
```

### IAM Roles

```hcl
# Task Execution Role (for ECS agent)
resource "aws_iam_role" "task_execution" {
  name = "rideflow-task-execution-role"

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
}

resource "aws_iam_role_policy_attachment" "task_execution" {
  role       = aws_iam_role.task_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Additional policy for Secrets Manager
resource "aws_iam_role_policy" "task_execution_secrets" {
  name = "secrets-access"
  role = aws_iam_role.task_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "secretsmanager:GetSecretValue",
        "ssm:GetParameters"
      ]
      Resource = [
        "arn:aws:secretsmanager:${var.aws_region}:${var.account_id}:secret:rideflow/*",
        "arn:aws:ssm:${var.aws_region}:${var.account_id}:parameter/rideflow/*"
      ]
    }]
  })
}

# Task Role (for application)
resource "aws_iam_role" "task" {
  name = "rideflow-${var.service_name}-task-role"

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
}
```

---

## Secrets Management

### Migration from K8s Secrets

| K8s Secret | AWS Secrets Manager Path |
|------------|--------------------------|
| database-secrets | rideflow/prod/database |
| redis-credentials | rideflow/prod/redis |
| jwt-secret | rideflow/prod/jwt |
| stripe-api-key | rideflow/prod/stripe |
| twilio-credentials | rideflow/prod/twilio |
| google-maps-key | rideflow/prod/google-maps |

### SSM Parameters

| K8s ConfigMap | SSM Parameter Path |
|---------------|-------------------|
| DATABASE_HOST | /rideflow/prod/database/host |
| REDIS_HOST | /rideflow/prod/redis/host |
| LOG_LEVEL | /rideflow/prod/config/log-level |
| NODE_ENV | /rideflow/prod/config/node-env |

---

## Monitoring & Observability

### CloudWatch Configuration

```hcl
resource "aws_cloudwatch_log_group" "ecs" {
  for_each = toset(var.service_names)

  name              = "/ecs/${each.value}"
  retention_in_days = var.environment == "prod" ? 30 : 7

  tags = local.common_tags
}

resource "aws_cloudwatch_metric_alarm" "cpu_high" {
  for_each = toset(var.service_names)

  alarm_name          = "${each.value}-cpu-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/ECS"
  period              = 60
  statistic           = "Average"
  threshold           = 80

  dimensions = {
    ClusterName = aws_ecs_cluster.rideflow.name
    ServiceName = each.value
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
}
```

### Container Insights

Container Insights enabled at cluster level provides:
- CPU/Memory utilization per service
- Network traffic metrics
- Task health status
- Application-level metrics

---

## Deployment Strategy

### Blue-Green Deployment (Optional)

For critical services, implement blue-green deployment:

```hcl
resource "aws_ecs_service" "service" {
  # ... other config ...

  deployment_controller {
    type = "CODE_DEPLOY"
  }
}

resource "aws_codedeploy_deployment_group" "service" {
  app_name               = aws_codedeploy_app.ecs.name
  deployment_group_name  = "${var.service_name}-deployment-group"
  service_role_arn       = aws_iam_role.codedeploy.arn
  deployment_config_name = "CodeDeployDefault.ECSAllAtOnce"

  ecs_service {
    cluster_name = aws_ecs_cluster.rideflow.name
    service_name = aws_ecs_service.service.name
  }

  blue_green_deployment_config {
    deployment_ready_option {
      action_on_timeout = "CONTINUE_DEPLOYMENT"
    }

    terminate_blue_instances_on_deployment_success {
      action                           = "TERMINATE"
      termination_wait_time_in_minutes = 5
    }
  }

  load_balancer_info {
    target_group_pair_info {
      prod_traffic_route {
        listener_arns = [aws_lb_listener.https.arn]
      }

      target_group {
        name = aws_lb_target_group.blue.name
      }

      target_group {
        name = aws_lb_target_group.green.name
      }
    }
  }
}
```

### Rolling Update (Default)

Standard rolling update with circuit breaker:
- Maximum 200% capacity during deployment
- Minimum 100% healthy at all times
- Automatic rollback on failure

---

## Architecture Decision Records

### ADR-001: Fargate vs EC2 Launch Type

**Decision:** Use Fargate exclusively
**Rationale:**
- Eliminates node management overhead
- Automatic scaling without capacity planning
- Pay only for actual task resources
- Built-in security patching

### ADR-002: Single ALB vs Multiple ALBs

**Decision:** Single ALB with path-based routing
**Rationale:**
- Reduced cost ($16/month vs $272/month)
- Simplified SSL certificate management
- Easier monitoring and logging
- Path-based routing meets all requirements

### ADR-003: Service Discovery Method

**Decision:** AWS Cloud Map with private DNS
**Rationale:**
- Native ECS integration
- No additional load balancers for internal traffic
- Simple DNS-based discovery
- Health check integration

---

## Next Steps

1. Create Terraform module structure
2. Implement ECS cluster module
3. Implement service module (reusable)
4. Implement ALB module
5. Implement IAM module
6. Create environment configurations
7. Test in dev environment
8. Migrate services progressively

---

**Document Owner:** Platform Architect Agent
**Review Status:** Pending Engineering Review
