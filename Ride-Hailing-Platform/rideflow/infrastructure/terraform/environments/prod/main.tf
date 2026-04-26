# ===========================================
# Production Environment — Module Composition
# ===========================================
# Full production topology: multi-AZ, large
# instances, CDN + WAF + backup + CloudTrail,
# read replicas, cluster mode Redis, dedicated
# master OpenSearch nodes.
# ===========================================

data "aws_caller_identity" "current" {}

locals {
  common_tags = {
    Project     = "RideFlow"
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# ===========================================
# 1. Networking (VPC, Subnets, Security Groups)
# ===========================================

module "networking" {
  source = "../../modules/networking"

  resource_prefix       = var.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  availability_zones    = var.availability_zones
  vpc_cidr              = var.vpc_cidr
  public_subnet_cidrs   = var.public_subnet_cidrs
  private_subnet_cidrs  = var.private_subnet_cidrs
  database_subnet_cidrs = var.database_subnet_cidrs
}

# ===========================================
# 2. Compute (EKS)
# ===========================================

module "compute" {
  source = "../../modules/compute"

  resource_prefix            = var.resource_prefix
  environment                = var.environment
  tags                       = local.common_tags
  vpc_id                     = module.networking.vpc_id
  private_subnet_ids         = module.networking.private_subnet_ids
  eks_security_group_id      = module.networking.eks_security_group_id
  eks_cluster_version        = var.eks_cluster_version
  eks_node_instance_types    = var.eks_node_instance_types
  eks_desired_capacity       = var.eks_desired_capacity
  eks_min_size               = var.eks_min_size
  eks_max_size               = var.eks_max_size
  enable_spot_instances      = var.enable_spot_instances
  eks_endpoint_public_access = false
}

# ===========================================
# 3. Security (KMS, Secrets Manager, WAF)
# ===========================================

module "security" {
  source = "../../modules/security"

  resource_prefix       = var.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  eks_oidc_provider_arn = module.compute.eks_oidc_provider_arn
  eks_oidc_provider     = module.compute.eks_oidc_provider
}

# ===========================================
# 4. Database (RDS PostgreSQL + DocumentDB)
# ===========================================

module "database" {
  source = "../../modules/database"

  resource_prefix            = var.resource_prefix
  environment                = var.environment
  tags                       = local.common_tags
  vpc_id                     = module.networking.vpc_id
  database_subnet_ids        = module.networking.database_subnet_ids
  database_security_group_id = module.networking.database_security_group_id
  postgres_admin_login       = var.postgres_admin_login
  postgres_instance_class    = var.postgres_instance_class
  postgres_allocated_storage = var.postgres_allocated_storage
  documentdb_instance_class  = var.documentdb_instance_class
  documentdb_instance_count  = var.documentdb_instance_count
  secrets_manager_arn        = module.security.secrets_manager_arn
}

# ===========================================
# 5. Cache (ElastiCache Redis)
# ===========================================

module "cache" {
  source = "../../modules/cache"

  resource_prefix             = var.resource_prefix
  environment                 = var.environment
  tags                        = local.common_tags
  vpc_id                      = module.networking.vpc_id
  cache_subnet_ids            = module.networking.database_subnet_ids
  cache_security_group_id     = module.networking.cache_security_group_id
  elasticache_node_type       = var.elasticache_node_type
  elasticache_num_cache_nodes = var.elasticache_num_cache_nodes
  secrets_manager_arn         = module.security.secrets_manager_arn
}

# ===========================================
# 6. MSK (Kafka) — auto-scaling enabled
# ===========================================

module "msk" {
  source = "../../modules/msk"

  cluster_name               = "${var.resource_prefix}-msk"
  environment                = var.environment
  tags                       = local.common_tags
  vpc_id                     = module.networking.vpc_id
  subnet_ids                 = module.networking.private_subnet_ids
  instance_type              = var.msk_instance_type
  broker_count               = var.msk_broker_count
  ebs_volume_size            = var.msk_ebs_volume_size
  ebs_volume_max_size        = 500
  enable_storage_autoscaling = true
  eks_security_group_id      = module.networking.eks_security_group_id
  kms_key_arn                = module.security.kms_key_arn
  create_kms_key             = false
  sasl_scram_password        = var.msk_sasl_scram_password
  alarm_sns_topic_arn        = module.monitoring.sns_topic_alerts_arn
}

# ===========================================
# 7. OpenSearch — 3 data + 3 dedicated masters
# ===========================================

module "opensearch" {
  source = "../../modules/opensearch"

  domain_name              = "${var.resource_prefix}-search"
  environment              = var.environment
  tags                     = local.common_tags
  vpc_id                   = module.networking.vpc_id
  subnet_ids               = module.networking.private_subnet_ids
  eks_security_group_id    = module.networking.eks_security_group_id
  instance_type            = var.opensearch_instance_type
  instance_count           = var.opensearch_instance_count
  ebs_volume_size          = var.opensearch_ebs_volume_size
  master_instance_type     = var.opensearch_master_instance_type
  master_instance_count    = var.opensearch_master_instance_count
  kms_key_arn              = module.security.kms_key_arn
  create_kms_key           = false
  master_user_password     = var.opensearch_master_user_password
  alarm_sns_topic_arn      = module.monitoring.sns_topic_alerts_arn
}

# ===========================================
# 8. Container Registry (ECR)
# ===========================================

module "registry" {
  source = "../../modules/registry"

  resource_prefix       = var.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  enable_kms_encryption = true
  kms_key_arn           = module.security.kms_key_arn
}

# ===========================================
# 9. Load Balancer (ALB)
# ===========================================

module "loadbalancer" {
  source = "../../modules/loadbalancer"

  resource_prefix   = var.resource_prefix
  environment       = var.environment
  tags              = local.common_tags
  vpc_id            = module.networking.vpc_id
  public_subnet_ids = module.networking.public_subnet_ids
  waf_web_acl_arn   = module.security.waf_web_acl_arn
  certificate_arn   = var.certificate_arn
}

# ===========================================
# 10. CDN (CloudFront)
# ===========================================

module "cdn" {
  source = "../../modules/cdn"
  count  = var.enable_cdn ? 1 : 0

  resource_prefix       = var.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  alb_dns_name          = module.loadbalancer.alb_dns_name
  waf_web_acl_arn       = module.security.waf_web_acl_arn
  enable_kms_encryption = true
  kms_key_arn           = module.security.kms_key_arn
}

# ===========================================
# 11. Monitoring (CloudWatch)
# ===========================================

module "monitoring" {
  source = "../../modules/monitoring"

  resource_prefix    = var.resource_prefix
  environment        = var.environment
  tags               = local.common_tags
  aws_region         = var.aws_region
  eks_cluster_name   = module.compute.eks_cluster_name
  rds_instance_id    = module.database.rds_instance_id
  elasticache_id     = module.cache.elasticache_id
  backup_vault_name  = var.enable_backup ? module.backup[0].backup_vault_name : ""
}

# ===========================================
# 12. Backup — 30-day retention + cross-region DR
# ===========================================

module "backup" {
  source = "../../modules/backup"
  count  = var.enable_backup ? 1 : 0

  resource_prefix       = var.resource_prefix
  environment           = var.environment
  tags                  = local.common_tags
  kms_key_arn           = module.security.kms_key_arn
  backup_retention_days = 30
  rds_arn               = module.database.rds_instance_id
}

# ===========================================
# 13. CloudTrail — full audit logging
# ===========================================

module "cloudtrail" {
  source = "../../modules/cloudtrail"
  count  = var.enable_cloudtrail ? 1 : 0

  prefix                   = var.resource_prefix
  tags                     = local.common_tags
  is_multi_region_trail    = true
  enable_insights          = true
  enable_security_alerts   = true
  alarm_actions            = [module.monitoring.sns_topic_alerts_arn]
  cloudwatch_log_retention_days = 365
  log_retention_days       = 2555
}

# ===========================================
# 14. SES (Email)
# ===========================================

module "ses" {
  source = "../../modules/ses"

  resource_prefix = var.resource_prefix
  environment     = var.environment
  tags            = local.common_tags
  domain_name     = var.ses_domain_name
  dmarc_policy    = "reject"
}

# ===========================================
# 15. IRSA (IAM Roles for Service Accounts)
# ===========================================

module "irsa" {
  source = "../../modules/irsa"

  environment       = var.environment
  resource_prefix   = var.resource_prefix
  aws_region        = var.aws_region
  account_id        = data.aws_caller_identity.current.account_id
  oidc_provider_arn = module.compute.eks_oidc_provider_arn
  oidc_provider_url = module.compute.eks_oidc_provider
  kms_key_arn       = module.security.kms_key_arn
  tags              = local.common_tags
}
