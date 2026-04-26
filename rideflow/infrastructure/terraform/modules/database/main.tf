# ===========================================
# RideFlow Database Module (AWS RDS + DocumentDB)
# ===========================================

resource "random_password" "postgres" {
  length           = 32
  special          = true
  override_special = "!#$%&()*+,-.:;<=>?[]^_{|}~"
}

resource "random_password" "documentdb" {
  length           = 32
  special          = true
  override_special = "!#$%&()*+,-.:;<=>?[]^_{|}~"
}

resource "aws_db_parameter_group" "postgres" {
  family = var.postgres_family
  name   = "${var.resource_prefix}-postgres-params"

  parameter {
    name  = "log_connections"
    value = "1"
  }

  parameter {
    name  = "log_disconnections"
    value = "1"
  }

  tags = var.tags
}

resource "aws_db_instance" "postgres" {
  identifier     = "${var.resource_prefix}-postgres"
  engine         = "postgres"
  engine_version = var.postgres_engine_version
  instance_class = var.postgres_instance_class

  allocated_storage     = var.postgres_allocated_storage
  max_allocated_storage = var.postgres_allocated_storage * 2
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = var.postgres_db_name
  username = var.postgres_admin_login
  password = random_password.postgres.result

  db_subnet_group_name   = "${var.resource_prefix}-db-subnet-group"
  vpc_security_group_ids = [var.database_security_group_id]
  parameter_group_name   = aws_db_parameter_group.postgres.name

  multi_az               = var.environment == "prod"
  publicly_accessible    = false
  skip_final_snapshot    = var.environment != "prod"
  deletion_protection    = var.environment == "prod"

  backup_retention_period = var.environment == "prod" ? 30 : 7
  backup_window           = "02:00-03:00"
  maintenance_window      = "sun:03:00-sun:04:00"

  performance_insights_enabled = true
  monitoring_interval          = 60
  monitoring_role_arn          = aws_iam_role.rds_monitoring.arn

  tags = var.tags
}

resource "aws_iam_role" "rds_monitoring" {
  name = "${var.resource_prefix}-rds-monitoring"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "monitoring.rds.amazonaws.com" }
    }]
  })

  tags = var.tags
}

resource "aws_iam_role_policy_attachment" "rds_monitoring" {
  role       = aws_iam_role.rds_monitoring.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonRDSEnhancedMonitoringRole"
}

resource "aws_docdb_cluster_parameter_group" "main" {
  family = var.documentdb_family
  name   = "${var.resource_prefix}-docdb-params"

  parameter {
    name  = "tls"
    value = "enabled"
  }

  tags = var.tags
}

resource "aws_docdb_cluster" "main" {
  cluster_identifier              = "${var.resource_prefix}-docdb"
  engine                          = "docdb"
  master_username                 = var.documentdb_admin_login
  master_password                 = random_password.documentdb.result
  db_subnet_group_name            = "${var.resource_prefix}-db-subnet-group"
  vpc_security_group_ids          = [var.database_security_group_id]
  db_cluster_parameter_group_name = aws_docdb_cluster_parameter_group.main.name

  storage_encrypted       = true
  skip_final_snapshot     = var.environment != "prod"
  deletion_protection     = var.environment == "prod"
  backup_retention_period = var.environment == "prod" ? 30 : 7
  preferred_backup_window = "02:00-03:00"

  tags = var.tags
}

resource "aws_docdb_cluster_instance" "main" {
  count              = var.documentdb_instance_count
  identifier         = "${var.resource_prefix}-docdb-${count.index + 1}"
  cluster_identifier = aws_docdb_cluster.main.id
  instance_class     = var.documentdb_instance_class

  tags = var.tags
}

resource "aws_secretsmanager_secret" "postgres_password" {
  name = "${var.resource_prefix}/postgres-password"
  tags = var.tags
}

resource "aws_secretsmanager_secret_version" "postgres_password" {
  secret_id = aws_secretsmanager_secret.postgres_password.id
  secret_string = jsonencode({
    username = var.postgres_admin_login
    password = random_password.postgres.result
    host     = aws_db_instance.postgres.endpoint
    port     = 5432
    database = "rideflow"
  })
}

resource "aws_secretsmanager_secret" "documentdb_password" {
  name = "${var.resource_prefix}/documentdb-password"
  tags = var.tags
}

resource "aws_secretsmanager_secret_version" "documentdb_password" {
  secret_id = aws_secretsmanager_secret.documentdb_password.id
  secret_string = jsonencode({
    username = "rideflow_admin"
    password = random_password.documentdb.result
    host     = aws_docdb_cluster.main.endpoint
    port     = 27017
  })
}
