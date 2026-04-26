# ===========================================
# Aurora Serverless v2 Configuration
# Cost-Optimized Database for Variable Workloads
# ===========================================

locals {
  # Use Aurora Serverless v2 for dev/staging, provisioned for prod
  use_serverless = var.use_aurora_serverless || var.environment != "prod"

  cost_tags = merge(var.tags, {
    CostCenter    = "rideflow-database"
    Environment   = var.environment
    ManagedBy     = "terraform"
    CostOptimized = "true"
  })
}

# ===========================================
# Aurora Serverless v2 Cluster Parameter Group
# ===========================================

resource "aws_rds_cluster_parameter_group" "aurora_serverless" {
  count  = local.use_serverless ? 1 : 0
  family = "aurora-postgresql15"
  name   = "${var.resource_prefix}-aurora-serverless-params"

  parameter {
    name  = "log_connections"
    value = "1"
  }

  parameter {
    name  = "log_disconnections"
    value = "1"
  }

  parameter {
    name         = "shared_preload_libraries"
    value        = "pg_stat_statements"
    apply_method = "pending-reboot"
  }

  # Performance optimization
  parameter {
    name  = "log_min_duration_statement"
    value = "1000"  # Log queries taking more than 1 second
  }

  tags = local.cost_tags
}

# ===========================================
# Aurora Serverless v2 Cluster
# ===========================================

resource "aws_rds_cluster" "aurora_serverless" {
  count = local.use_serverless ? 1 : 0

  cluster_identifier = "${var.resource_prefix}-aurora-serverless"
  engine             = "aurora-postgresql"
  engine_mode        = "provisioned"
  engine_version     = "15.4"

  database_name   = "rideflow"
  master_username = var.postgres_admin_login
  master_password = random_password.postgres.result

  db_subnet_group_name            = var.db_subnet_group_name
  vpc_security_group_ids          = [var.database_security_group_id]
  db_cluster_parameter_group_name = aws_rds_cluster_parameter_group.aurora_serverless[0].name

  storage_encrypted   = true
  kms_key_id          = var.kms_key_arn
  skip_final_snapshot = var.environment != "prod"
  deletion_protection = var.environment == "prod"

  backup_retention_period      = var.environment == "prod" ? 30 : 7
  preferred_backup_window      = "02:00-03:00"
  preferred_maintenance_window = "sun:03:00-sun:04:00"

  # Serverless v2 scaling configuration
  # Min: 0.5 ACU = $0.06/hour, Max: 16 ACU for burst capacity
  serverlessv2_scaling_configuration {
    min_capacity = var.aurora_min_capacity  # 0.5 ACU for dev, 2 for prod
    max_capacity = var.aurora_max_capacity  # 4 ACU for dev, 16 for prod
  }

  # Enable auto-pause for dev/staging (serverless v2 scales down automatically)
  # When traffic is low, Aurora Serverless v2 scales down to minimum ACUs

  # Enable Enhanced Monitoring and Logs
  enabled_cloudwatch_logs_exports = ["postgresql"]

  # Enable IAM authentication
  iam_database_authentication_enabled = true

  tags = local.cost_tags

  lifecycle {
    prevent_destroy = false
  }
}

# ===========================================
# Aurora Serverless v2 Instances
# ===========================================

resource "aws_rds_cluster_instance" "aurora_serverless" {
  count = local.use_serverless ? var.aurora_instance_count : 0

  identifier         = "${var.resource_prefix}-aurora-${count.index + 1}"
  cluster_identifier = aws_rds_cluster.aurora_serverless[0].id
  instance_class     = "db.serverless"
  engine             = aws_rds_cluster.aurora_serverless[0].engine
  engine_version     = aws_rds_cluster.aurora_serverless[0].engine_version

  publicly_accessible = false
  monitoring_interval = 60
  monitoring_role_arn = aws_iam_role.rds_monitoring.arn

  # Performance Insights for query analysis
  performance_insights_enabled          = true
  performance_insights_retention_period = var.environment == "prod" ? 731 : 7
  performance_insights_kms_key_id       = var.kms_key_arn

  # Enable auto minor version upgrade
  auto_minor_version_upgrade = true

  tags = merge(local.cost_tags, {
    Name     = "${var.resource_prefix}-aurora-${count.index + 1}"
    Instance = count.index + 1
  })
}

# ===========================================
# Auto-Pause Lambda for Dev/Staging
# Pauses the cluster during off-hours
# ===========================================

resource "aws_lambda_function" "aurora_auto_pause" {
  count = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0

  function_name = "${var.resource_prefix}-aurora-auto-pause"
  role          = aws_iam_role.aurora_auto_pause[0].arn
  handler       = "index.handler"
  runtime       = "python3.11"
  timeout       = 30

  filename         = data.archive_file.aurora_auto_pause[0].output_path
  source_code_hash = data.archive_file.aurora_auto_pause[0].output_base64sha256

  environment {
    variables = {
      CLUSTER_IDENTIFIER = aws_rds_cluster.aurora_serverless[0].cluster_identifier
      ACTION             = "pause"  # Will be overridden by EventBridge
    }
  }

  tags = local.cost_tags
}

data "archive_file" "aurora_auto_pause" {
  count       = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  type        = "zip"
  output_path = "${path.module}/aurora_auto_pause.zip"

  source {
    content  = <<-EOF
import boto3
import os

def handler(event, context):
    rds = boto3.client('rds')
    cluster_id = os.environ['CLUSTER_IDENTIFIER']
    action = event.get('action', os.environ.get('ACTION', 'status'))

    if action == 'pause':
        # Scale down to minimum capacity
        rds.modify_db_cluster(
            DBClusterIdentifier=cluster_id,
            ServerlessV2ScalingConfiguration={
                'MinCapacity': 0.5,
                'MaxCapacity': 0.5
            },
            ApplyImmediately=True
        )
        return {'status': 'scaled_down', 'cluster': cluster_id}
    elif action == 'resume':
        # Scale up to normal capacity
        rds.modify_db_cluster(
            DBClusterIdentifier=cluster_id,
            ServerlessV2ScalingConfiguration={
                'MinCapacity': 0.5,
                'MaxCapacity': 4.0
            },
            ApplyImmediately=True
        )
        return {'status': 'scaled_up', 'cluster': cluster_id}
    else:
        cluster = rds.describe_db_clusters(DBClusterIdentifier=cluster_id)
        return {'status': cluster['DBClusters'][0]['Status'], 'cluster': cluster_id}
EOF
    filename = "index.py"
  }
}

resource "aws_iam_role" "aurora_auto_pause" {
  count = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  name  = "${var.resource_prefix}-aurora-auto-pause-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })

  tags = local.cost_tags
}

resource "aws_iam_role_policy" "aurora_auto_pause" {
  count = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  name  = "aurora-auto-pause-policy"
  role  = aws_iam_role.aurora_auto_pause[0].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "rds:ModifyDBCluster",
          "rds:DescribeDBClusters"
        ]
        Resource = aws_rds_cluster.aurora_serverless[0].arn
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup",
          "logs:CreateLogStream",
          "logs:PutLogEvents"
        ]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}

# Schedule to pause during off-hours (10 PM - 6 AM)
resource "aws_cloudwatch_event_rule" "aurora_pause" {
  count               = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  name                = "${var.resource_prefix}-aurora-pause"
  description         = "Pause Aurora Serverless during off-hours"
  schedule_expression = "cron(0 22 ? * MON-FRI *)"  # 10 PM weekdays

  tags = local.cost_tags
}

resource "aws_cloudwatch_event_target" "aurora_pause" {
  count     = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  rule      = aws_cloudwatch_event_rule.aurora_pause[0].name
  target_id = "aurora-pause"
  arn       = aws_lambda_function.aurora_auto_pause[0].arn

  input = jsonencode({ action = "pause" })
}

resource "aws_cloudwatch_event_rule" "aurora_resume" {
  count               = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  name                = "${var.resource_prefix}-aurora-resume"
  description         = "Resume Aurora Serverless during work hours"
  schedule_expression = "cron(0 6 ? * MON-FRI *)"  # 6 AM weekdays

  tags = local.cost_tags
}

resource "aws_cloudwatch_event_target" "aurora_resume" {
  count     = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  rule      = aws_cloudwatch_event_rule.aurora_resume[0].name
  target_id = "aurora-resume"
  arn       = aws_lambda_function.aurora_auto_pause[0].arn

  input = jsonencode({ action = "resume" })
}

resource "aws_lambda_permission" "aurora_pause" {
  count         = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  statement_id  = "AllowEventBridgePause"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.aurora_auto_pause[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.aurora_pause[0].arn
}

resource "aws_lambda_permission" "aurora_resume" {
  count         = local.use_serverless && var.enable_auto_pause && var.environment != "prod" ? 1 : 0
  statement_id  = "AllowEventBridgeResume"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.aurora_auto_pause[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.aurora_resume[0].arn
}

# ===========================================
# Secrets Manager for Aurora Serverless
# ===========================================

resource "aws_secretsmanager_secret" "aurora_serverless" {
  count = local.use_serverless ? 1 : 0
  name  = "${var.resource_prefix}/aurora-serverless-credentials"

  tags = local.cost_tags
}

resource "aws_secretsmanager_secret_version" "aurora_serverless" {
  count     = local.use_serverless ? 1 : 0
  secret_id = aws_secretsmanager_secret.aurora_serverless[0].id

  secret_string = jsonencode({
    username = var.postgres_admin_login
    password = random_password.postgres.result
    host     = aws_rds_cluster.aurora_serverless[0].endpoint
    port     = 5432
    database = "rideflow"
    engine   = "aurora-postgresql"
  })
}
