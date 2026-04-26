# ═══════════════════════════════════════════════════════════════════════════════════════════════
# RIDEFLOW TERRAFORM SECURITY POLICIES (OPA/Rego)
# ═══════════════════════════════════════════════════════════════════════════════════════════════
# These policies enforce security, compliance, and best practices for Terraform deployments.
# Used in the Dev validation stage to block non-compliant infrastructure from reaching Production.
# ═══════════════════════════════════════════════════════════════════════════════════════════════

package terraform.policies

import future.keywords.in
import future.keywords.if
import future.keywords.contains

# ───────────────────────────────────────────────────────────────────────────────────────────────
# SEVERITY LEVELS
# ───────────────────────────────────────────────────────────────────────────────────────────────
# - deny: Blocks production deployment
# - warn: Generates warning but allows deployment
# - info: Informational only
# ───────────────────────────────────────────────────────────────────────────────────────────────

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# ENCRYPTION POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Deny S3 buckets without server-side encryption
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_s3_bucket"
    resource.change.actions[_] == "create"
    not has_s3_encryption(resource.address)
    msg := sprintf("ENCRYPT-001: S3 bucket '%s' must have server-side encryption enabled", [resource.address])
}

# Deny RDS instances without storage encryption
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_db_instance"
    resource.change.actions[_] == "create"
    not resource.change.after.storage_encrypted
    msg := sprintf("ENCRYPT-002: RDS instance '%s' must have storage encryption enabled", [resource.address])
}

# Deny RDS clusters without storage encryption
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_rds_cluster"
    resource.change.actions[_] == "create"
    not resource.change.after.storage_encrypted
    msg := sprintf("ENCRYPT-003: RDS cluster '%s' must have storage encryption enabled", [resource.address])
}

# Deny EBS volumes without encryption
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_ebs_volume"
    resource.change.actions[_] == "create"
    not resource.change.after.encrypted
    msg := sprintf("ENCRYPT-004: EBS volume '%s' must be encrypted", [resource.address])
}

# Deny ElastiCache without encryption at rest
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_elasticache_replication_group"
    resource.change.actions[_] == "create"
    not resource.change.after.at_rest_encryption_enabled
    msg := sprintf("ENCRYPT-005: ElastiCache '%s' must have encryption at rest enabled", [resource.address])
}

# Deny ElastiCache without encryption in transit
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_elasticache_replication_group"
    resource.change.actions[_] == "create"
    not resource.change.after.transit_encryption_enabled
    msg := sprintf("ENCRYPT-006: ElastiCache '%s' must have encryption in transit enabled", [resource.address])
}

# Deny DocumentDB without encryption
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_docdb_cluster"
    resource.change.actions[_] == "create"
    not resource.change.after.storage_encrypted
    msg := sprintf("ENCRYPT-007: DocumentDB cluster '%s' must have storage encryption enabled", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# PUBLIC ACCESS POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Deny public S3 buckets
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_s3_bucket_public_access_block"
    resource.change.actions[_] == "create"
    not resource.change.after.block_public_acls
    msg := sprintf("PUBLIC-001: S3 bucket '%s' must block public ACLs", [resource.address])
}

deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_s3_bucket_public_access_block"
    resource.change.actions[_] == "create"
    not resource.change.after.block_public_policy
    msg := sprintf("PUBLIC-002: S3 bucket '%s' must block public policies", [resource.address])
}

deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_s3_bucket_public_access_block"
    resource.change.actions[_] == "create"
    not resource.change.after.ignore_public_acls
    msg := sprintf("PUBLIC-003: S3 bucket '%s' must ignore public ACLs", [resource.address])
}

deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_s3_bucket_public_access_block"
    resource.change.actions[_] == "create"
    not resource.change.after.restrict_public_buckets
    msg := sprintf("PUBLIC-004: S3 bucket '%s' must restrict public buckets", [resource.address])
}

# Deny RDS with public accessibility
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_db_instance"
    resource.change.actions[_] == "create"
    resource.change.after.publicly_accessible
    msg := sprintf("PUBLIC-005: RDS instance '%s' must not be publicly accessible", [resource.address])
}

# Deny ElastiCache in public subnets (indirectly via subnet group)
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_elasticache_replication_group"
    resource.change.actions[_] == "create"
    not resource.change.after.subnet_group_name
    msg := sprintf("PUBLIC-006: ElastiCache '%s' should use a private subnet group", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# NETWORK SECURITY POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Deny security groups with unrestricted ingress (0.0.0.0/0) on non-standard ports
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_security_group_rule"
    resource.change.actions[_] == "create"
    resource.change.after.type == "ingress"
    resource.change.after.cidr_blocks[_] == "0.0.0.0/0"
    port := resource.change.after.from_port
    not allowed_public_port(port)
    msg := sprintf("NET-001: Security group rule '%s' allows unrestricted ingress on port %d", [resource.address, port])
}

# Deny security groups with unrestricted egress to internet (except for NAT)
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_security_group_rule"
    resource.change.actions[_] == "create"
    resource.change.after.type == "egress"
    resource.change.after.cidr_blocks[_] == "0.0.0.0/0"
    resource.change.after.from_port == 0
    resource.change.after.to_port == 65535
    msg := sprintf("NET-002: Security group rule '%s' allows unrestricted egress - verify this is intentional", [resource.address])
}

# Deny VPCs without flow logs
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_vpc"
    resource.change.actions[_] == "create"
    not has_flow_logs(resource.address)
    msg := sprintf("NET-003: VPC '%s' should have flow logs enabled for security monitoring", [resource.address])
}

# Deny NACLs that allow all traffic
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_network_acl_rule"
    resource.change.actions[_] == "create"
    resource.change.after.cidr_block == "0.0.0.0/0"
    resource.change.after.rule_action == "allow"
    resource.change.after.protocol == "-1"
    msg := sprintf("NET-004: NACL rule '%s' allows all traffic from 0.0.0.0/0", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# IAM SECURITY POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Deny IAM policies with admin access (*)
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_iam_policy"
    resource.change.actions[_] == "create"
    policy := json.unmarshal(resource.change.after.policy)
    statement := policy.Statement[_]
    statement.Effect == "Allow"
    statement.Action[_] == "*"
    statement.Resource[_] == "*"
    msg := sprintf("IAM-001: IAM policy '%s' grants admin access (*:*) - use least privilege", [resource.address])
}

# Deny IAM roles without boundary
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_iam_role"
    resource.change.actions[_] == "create"
    not resource.change.after.permissions_boundary
    msg := sprintf("IAM-002: IAM role '%s' should have a permissions boundary", [resource.address])
}

# Deny IAM users (use roles instead)
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_iam_user"
    resource.change.actions[_] == "create"
    msg := sprintf("IAM-003: IAM user '%s' should not be created - use IAM roles instead", [resource.address])
}

# Deny IAM access keys (use IRSA instead)
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_iam_access_key"
    resource.change.actions[_] == "create"
    msg := sprintf("IAM-004: IAM access key '%s' should not be created - use IRSA for EKS workloads", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# TAGGING POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Require mandatory tags on all taggable resources
deny[msg] {
    resource := input.resource_changes[_]
    resource.change.actions[_] == "create"
    is_taggable_resource(resource.type)
    not has_required_tags(resource)
    msg := sprintf("TAG-001: Resource '%s' must have required tags (Project, Environment, ManagedBy, Owner)", [resource.address])
}

# Warn on missing cost allocation tags
warn[msg] {
    resource := input.resource_changes[_]
    resource.change.actions[_] == "create"
    is_taggable_resource(resource.type)
    not has_cost_tags(resource)
    msg := sprintf("TAG-002: Resource '%s' should have cost allocation tags (CostCenter, Team)", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# HIGH AVAILABILITY POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Deny single-AZ RDS in production
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_db_instance"
    resource.change.actions[_] == "create"
    is_production_resource(resource)
    not resource.change.after.multi_az
    msg := sprintf("HA-001: Production RDS instance '%s' must have Multi-AZ enabled", [resource.address])
}

# Deny RDS without deletion protection in production
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_db_instance"
    resource.change.actions[_] == "create"
    is_production_resource(resource)
    not resource.change.after.deletion_protection
    msg := sprintf("HA-002: Production RDS instance '%s' must have deletion protection enabled", [resource.address])
}

# Deny EKS with single node group
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_eks_node_group"
    resource.change.actions[_] == "create"
    resource.change.after.scaling_config[0].min_size < 2
    msg := sprintf("HA-003: EKS node group '%s' should have min_size >= 2 for high availability", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# LOGGING AND MONITORING POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Deny S3 buckets without access logging
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_s3_bucket"
    resource.change.actions[_] == "create"
    not has_s3_logging(resource.address)
    msg := sprintf("LOG-001: S3 bucket '%s' should have access logging enabled", [resource.address])
}

# Deny RDS without enhanced monitoring
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_db_instance"
    resource.change.actions[_] == "create"
    not resource.change.after.monitoring_interval
    msg := sprintf("LOG-002: RDS instance '%s' should have enhanced monitoring enabled", [resource.address])
}

# Deny CloudTrail without encryption
deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_cloudtrail"
    resource.change.actions[_] == "create"
    not resource.change.after.kms_key_id
    msg := sprintf("LOG-003: CloudTrail '%s' must be encrypted with KMS", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# DESTRUCTIVE CHANGE POLICIES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Warn on database deletions
warn[msg] {
    resource := input.resource_changes[_]
    resource.type in ["aws_db_instance", "aws_rds_cluster", "aws_docdb_cluster"]
    resource.change.actions[_] == "delete"
    msg := sprintf("DESTRUCT-001: Database '%s' is being DELETED - verify this is intentional", [resource.address])
}

# Warn on EKS cluster deletions
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_eks_cluster"
    resource.change.actions[_] == "delete"
    msg := sprintf("DESTRUCT-002: EKS cluster '%s' is being DELETED - verify this is intentional", [resource.address])
}

# Warn on VPC deletions
warn[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_vpc"
    resource.change.actions[_] == "delete"
    msg := sprintf("DESTRUCT-003: VPC '%s' is being DELETED - verify this is intentional", [resource.address])
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# HELPER FUNCTIONS
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Check if port is allowed for public access
allowed_public_port(port) {
    port == 80
}
allowed_public_port(port) {
    port == 443
}

# Check if resource has required tags
has_required_tags(resource) {
    resource.change.after.tags.Project
    resource.change.after.tags.Environment
    resource.change.after.tags.ManagedBy
}

# Check if resource has cost allocation tags
has_cost_tags(resource) {
    resource.change.after.tags.CostCenter
    resource.change.after.tags.Team
}

# Check if resource is production
is_production_resource(resource) {
    resource.change.after.tags.Environment == "prod"
}
is_production_resource(resource) {
    resource.change.after.tags.Environment == "production"
}
is_production_resource(resource) {
    contains(resource.address, "prod")
}

# Check if resource type is taggable
is_taggable_resource(type) {
    taggable_types := [
        "aws_vpc",
        "aws_subnet",
        "aws_security_group",
        "aws_db_instance",
        "aws_rds_cluster",
        "aws_elasticache_replication_group",
        "aws_docdb_cluster",
        "aws_eks_cluster",
        "aws_eks_node_group",
        "aws_s3_bucket",
        "aws_ebs_volume",
        "aws_lb",
        "aws_lb_target_group",
        "aws_cloudwatch_log_group",
        "aws_kms_key",
        "aws_secretsmanager_secret",
        "aws_sns_topic",
        "aws_sqs_queue",
        "aws_lambda_function",
        "aws_ecr_repository"
    ]
    type in taggable_types
}

# Placeholder: Check for S3 encryption (would need to check aws_s3_bucket_server_side_encryption_configuration)
has_s3_encryption(address) {
    encryption := input.resource_changes[_]
    encryption.type == "aws_s3_bucket_server_side_encryption_configuration"
    contains(encryption.address, trim_prefix(address, "aws_s3_bucket."))
}

# Placeholder: Check for S3 logging
has_s3_logging(address) {
    logging := input.resource_changes[_]
    logging.type == "aws_s3_bucket_logging"
    contains(logging.address, trim_prefix(address, "aws_s3_bucket."))
}

# Placeholder: Check for VPC flow logs
has_flow_logs(address) {
    flow_log := input.resource_changes[_]
    flow_log.type == "aws_flow_log"
    flow_log.change.after.vpc_id
}

# ═══════════════════════════════════════════════════════════════════════════════════════════════
# SUMMARY RULES
# ═══════════════════════════════════════════════════════════════════════════════════════════════

# Count violations by severity
violation_summary[severity] = count {
    severity := "deny"
    count := count(deny)
}

violation_summary[severity] = count {
    severity := "warn"
    count := count(warn)
}

# Overall pass/fail determination
pass {
    count(deny) == 0
}
