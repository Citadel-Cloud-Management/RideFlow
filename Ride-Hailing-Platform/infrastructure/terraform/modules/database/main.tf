# ===========================================
# RideFlow Database Module (AWS RDS + DocumentDB)
# ===========================================

# ===========================================
# RANDOM PASSWORD GENERATION
# ===========================================
resource "random_password" "postgres" {
  length           = 32
  special          = true
  override_special = "!#$%&*()-_=+[]{}:?"
}

resource "random_password" "documentdb" {
  length           = 32
  special          = true
  override_special = "!#$%&*()-_=+[]{}:?"
}

# ===========================================
# RDS POSTGRESQL
# ===========================================
resource "aws_db_parameter_group" "postgres" {
  name   = "${var.resource_prefix}-postgres-params"
  family = "postgres15"

  parameter {
    name  = "max_connections"
    value = "500"
  }

  parameter {
    name  = "shared_buffers"
    value = "{DBInstanceClassMemory/32768}"
  }

  tags = var.tags
}

resource "aws_db_instance" "postgres" {
  identifier     = "${var.resource_prefix}-postgres"
  engine         = "postgres"
  engine_version = "15"
  instance_class = var.postgres_instance_class

  allocated_storage     = var.postgres_storage_gb
  max_allocated_storage = var.postgres_storage_gb * 2
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = "rideflow"
  username = var.postgres_admin_login
  password = random_password.postgres.result

  db_subnet_group_name   = "${var.resource_prefix}-db-subnet-group"
  vpc_security_group_ids = [var.database_security_group_id]
  parameter_group_name   = aws_db_parameter_group.postgres.name

  multi_az               = var.environment == "prod"
  publicly_accessible    = false
  deletion_protection    = var.environment == "prod"
  skip_final_snapshot    = var.environment != "prod"
  final_snapshot_identifier = var.environment == "prod" ? "${var.resource_prefix}-postgres-final" : null

  backup_retention_period = var.environment == "prod" ? 30 : 7
  backup_window          = "02:00-03:00"
  maintenance_window     = "Sun:03:00-Sun:04:00"

  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]

  tags = var.tags
}

# ===========================================
# DOCUMENTDB (MongoDB Compatible)
# ===========================================
resource "aws_docdb_cluster_parameter_group" "main" {
  name   = "${var.resource_prefix}-docdb-params"
  family = "docdb5.0"

  parameter {
    name  = "tls"
    value = "enabled"
  }

  tags = var.tags
}

resource "aws_docdb_cluster" "main" {
  cluster_identifier     = "${var.resource_prefix}-docdb"
  engine                 = "docdb"
  master_username        = "rideflow_admin"
  master_password        = random_password.documentdb.result
  db_subnet_group_name   = "${var.resource_prefix}-db-subnet-group"
  vpc_security_group_ids = [var.database_security_group_id]

  db_cluster_parameter_group_name = aws_docdb_cluster_parameter_group.main.name

  backup_retention_period = var.environment == "prod" ? 30 : 7
  preferred_backup_window = "02:00-03:00"
  skip_final_snapshot     = var.environment != "prod"

  storage_encrypted = true
  deletion_protection = var.environment == "prod"

  tags = var.tags
}

resource "aws_docdb_cluster_instance" "main" {
  count              = var.environment == "prod" ? 3 : 1
  identifier         = "${var.resource_prefix}-docdb-${count.index + 1}"
  cluster_identifier = aws_docdb_cluster.main.id
  instance_class     = "db.r5.large"

  tags = var.tags
}

# ===========================================
# SECRETS MANAGER
# ===========================================
resource "aws_secretsmanager_secret" "postgres_password" {
  name = "${var.resource_prefix}/postgres-admin-password"
  tags = var.tags
}

resource "aws_secretsmanager_secret_version" "postgres_password" {
  secret_id     = aws_secretsmanager_secret.postgres_password.id
  secret_string = random_password.postgres.result
}

resource "aws_secretsmanager_secret" "postgres_connection" {
  name = "${var.resource_prefix}/postgres-connection-string"
  tags = var.tags
}

resource "aws_secretsmanager_secret_version" "postgres_connection" {
  secret_id = aws_secretsmanager_secret.postgres_connection.id
  secret_string = jsonencode({
    host     = aws_db_instance.postgres.endpoint
    port     = 5432
    database = "rideflow"
    username = var.postgres_admin_login
    password = random_password.postgres.result
  })
}

resource "aws_secretsmanager_secret" "documentdb_connection" {
  name = "${var.resource_prefix}/documentdb-connection-string"
  tags = var.tags
}

resource "aws_secretsmanager_secret_version" "documentdb_connection" {
  secret_id = aws_secretsmanager_secret.documentdb_connection.id
  secret_string = jsonencode({
    host     = aws_docdb_cluster.main.endpoint
    port     = 27017
    username = "rideflow_admin"
    password = random_password.documentdb.result
  })
}
