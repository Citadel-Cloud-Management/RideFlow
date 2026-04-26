# ===========================================
# AWS Organization Configuration
# RideFlow Platform Migration
# ===========================================
#
# IMPORTANT: This configuration manages AWS Organizations
# and should only be applied from the management account.
# Organization ID: o-14wy6xb785
# ===========================================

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
    key            = "organization/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "rideflow-terraform-locks"
    encrypt        = true
  }
}

provider "aws" {
  region = "us-east-1"

  default_tags {
    tags = {
      Project     = "RideFlow"
      ManagedBy   = "terraform"
      Environment = "organization"
      CostCenter  = "platform"
    }
  }
}

# ===========================================
# DATA SOURCES
# ===========================================

data "aws_organizations_organization" "current" {}

data "aws_caller_identity" "current" {}

# ===========================================
# ORGANIZATIONAL UNITS
# ===========================================

resource "aws_organizations_organizational_unit" "security" {
  name      = "Security"
  parent_id = data.aws_organizations_organization.current.roots[0].id
}

resource "aws_organizations_organizational_unit" "shared_services" {
  name      = "Shared-Services"
  parent_id = data.aws_organizations_organization.current.roots[0].id
}

resource "aws_organizations_organizational_unit" "workloads" {
  name      = "Workloads"
  parent_id = data.aws_organizations_organization.current.roots[0].id
}

resource "aws_organizations_organizational_unit" "workloads_dev" {
  name      = "Dev"
  parent_id = aws_organizations_organizational_unit.workloads.id
}

resource "aws_organizations_organizational_unit" "workloads_staging" {
  name      = "Staging"
  parent_id = aws_organizations_organizational_unit.workloads.id
}

resource "aws_organizations_organizational_unit" "workloads_prod" {
  name      = "Prod"
  parent_id = aws_organizations_organizational_unit.workloads.id
}

# ===========================================
# SERVICE CONTROL POLICIES
# ===========================================

# SCP 1: Deny Root Usage
resource "aws_organizations_policy" "deny_root_usage" {
  name        = "DenyRootUsage"
  description = "Deny all actions by root user"
  type        = "SERVICE_CONTROL_POLICY"

  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid       = "DenyRootUser"
        Effect    = "Deny"
        Action    = "*"
        Resource  = "*"
        Condition = {
          StringLike = {
            "aws:PrincipalArn" = "arn:aws:iam::*:root"
          }
        }
      }
    ]
  })
}

# SCP 2: Deny Organizations Changes
resource "aws_organizations_policy" "deny_organizations_changes" {
  name        = "DenyOrganizationsChanges"
  description = "Deny changes to AWS Organizations"
  type        = "SERVICE_CONTROL_POLICY"

  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "DenyOrganizationsAccess"
        Effect   = "Deny"
        Action   = "organizations:*"
        Resource = "*"
      }
    ]
  })
}

# SCP 3: Protect Audit Logs
resource "aws_organizations_policy" "protect_audit_logs" {
  name        = "ProtectAuditLogs"
  description = "Prevent tampering with CloudTrail and logs"
  type        = "SERVICE_CONTROL_POLICY"

  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DenyAuditTampering"
        Effect = "Deny"
        Action = [
          "cloudtrail:DeleteTrail",
          "cloudtrail:StopLogging",
          "cloudtrail:UpdateTrail",
          "logs:DeleteLogGroup",
          "logs:DeleteLogStream",
          "s3:DeleteBucket",
          "s3:DeleteObject"
        ]
        Resource = "*"
        Condition = {
          StringLike = {
            "aws:ResourceTag/Protected" = "true"
          }
        }
      }
    ]
  })
}

# SCP 4: Protect Production Deletes
resource "aws_organizations_policy" "protect_production_deletes" {
  name        = "ProtectProductionDeletes"
  description = "Prevent critical resource deletions in production"
  type        = "SERVICE_CONTROL_POLICY"

  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DenyCriticalDeletesInProd"
        Effect = "Deny"
        Action = [
          "ec2:TerminateInstances",
          "eks:DeleteCluster",
          "eks:DeleteNodegroup",
          "rds:DeleteDBInstance",
          "rds:DeleteDBCluster",
          "s3:DeleteBucket",
          "elasticloadbalancing:DeleteLoadBalancer",
          "elasticache:DeleteCacheCluster",
          "elasticache:DeleteReplicationGroup"
        ]
        Resource = "*"
        Condition = {
          StringEquals = {
            "aws:ResourceTag/Environment" = "prod"
          }
        }
      }
    ]
  })
}

# SCP 5: Deny Expensive Services in Non-Prod
resource "aws_organizations_policy" "deny_expensive_services" {
  name        = "DenyExpensiveServicesInNonProd"
  description = "Prevent expensive instance types in dev/staging"
  type        = "SERVICE_CONTROL_POLICY"

  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DenyExpensiveInstances"
        Effect = "Deny"
        Action = "ec2:RunInstances"
        Resource = "arn:aws:ec2:*:*:instance/*"
        Condition = {
          StringLike = {
            "ec2:InstanceType" = [
              "*.metal",
              "*.24xlarge",
              "*.16xlarge",
              "*.12xlarge",
              "p*.*",
              "inf*.*",
              "trn*.*",
              "dl*.*"
            ]
          }
        }
      },
      {
        Sid    = "DenyExpensiveServices"
        Effect = "Deny"
        Action = [
          "redshift:CreateCluster",
          "opensearch:CreateDomain",
          "sagemaker:CreateNotebookInstance",
          "sagemaker:CreateEndpoint"
        ]
        Resource = "*"
      }
    ]
  })
}

# SCP 6: Enforce Region Restriction
resource "aws_organizations_policy" "enforce_region_restriction" {
  name        = "EnforceRegionRestriction"
  description = "Restrict resources to approved regions only"
  type        = "SERVICE_CONTROL_POLICY"

  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "DenyNonApprovedRegions"
        Effect   = "Deny"
        Action   = "*"
        Resource = "*"
        Condition = {
          StringNotEquals = {
            "aws:RequestedRegion" = [
              "us-east-1",
              "us-west-2"
            ]
          }
          ArnNotLike = {
            "aws:PrincipalArn" = [
              "arn:aws:iam::*:role/OrganizationAccountAccessRole"
            ]
          }
        }
      }
    ]
  })
}

# SCP 7: Require Mandatory Tags
resource "aws_organizations_policy" "require_mandatory_tags" {
  name        = "RequireMandatoryTags"
  description = "Require cost allocation tags on resources"
  type        = "SERVICE_CONTROL_POLICY"

  content = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "DenyUntaggedResources"
        Effect = "Deny"
        Action = [
          "ec2:RunInstances",
          "rds:CreateDBInstance",
          "rds:CreateDBCluster",
          "eks:CreateCluster",
          "elasticloadbalancing:CreateLoadBalancer",
          "elasticache:CreateCacheCluster",
          "elasticache:CreateReplicationGroup"
        ]
        Resource = "*"
        Condition = {
          "Null" = {
            "aws:RequestTag/Environment" = "true"
          }
        }
      },
      {
        Sid    = "DenyMissingOwnerTag"
        Effect = "Deny"
        Action = [
          "ec2:RunInstances",
          "rds:CreateDBInstance",
          "eks:CreateCluster"
        ]
        Resource = "*"
        Condition = {
          "Null" = {
            "aws:RequestTag/Owner" = "true"
          }
        }
      },
      {
        Sid    = "DenyMissingCostCenterTag"
        Effect = "Deny"
        Action = [
          "ec2:RunInstances",
          "rds:CreateDBInstance",
          "eks:CreateCluster"
        ]
        Resource = "*"
        Condition = {
          "Null" = {
            "aws:RequestTag/CostCenter" = "true"
          }
        }
      }
    ]
  })
}

# ===========================================
# SCP ATTACHMENTS
# ===========================================

# Attach DenyRootUsage to root (all accounts)
resource "aws_organizations_policy_attachment" "deny_root_to_root" {
  policy_id = aws_organizations_policy.deny_root_usage.id
  target_id = data.aws_organizations_organization.current.roots[0].id
}

# Attach DenyOrganizationsChanges to all OUs except management
resource "aws_organizations_policy_attachment" "deny_org_changes_security" {
  policy_id = aws_organizations_policy.deny_organizations_changes.id
  target_id = aws_organizations_organizational_unit.security.id
}

resource "aws_organizations_policy_attachment" "deny_org_changes_shared" {
  policy_id = aws_organizations_policy.deny_organizations_changes.id
  target_id = aws_organizations_organizational_unit.shared_services.id
}

resource "aws_organizations_policy_attachment" "deny_org_changes_workloads" {
  policy_id = aws_organizations_policy.deny_organizations_changes.id
  target_id = aws_organizations_organizational_unit.workloads.id
}

# Attach ProtectAuditLogs to Security and Workloads
resource "aws_organizations_policy_attachment" "protect_audit_security" {
  policy_id = aws_organizations_policy.protect_audit_logs.id
  target_id = aws_organizations_organizational_unit.security.id
}

resource "aws_organizations_policy_attachment" "protect_audit_workloads" {
  policy_id = aws_organizations_policy.protect_audit_logs.id
  target_id = aws_organizations_organizational_unit.workloads.id
}

# Attach ProtectProductionDeletes to Prod only
resource "aws_organizations_policy_attachment" "protect_prod_deletes" {
  policy_id = aws_organizations_policy.protect_production_deletes.id
  target_id = aws_organizations_organizational_unit.workloads_prod.id
}

# Attach DenyExpensiveServices to Dev and Staging
resource "aws_organizations_policy_attachment" "deny_expensive_dev" {
  policy_id = aws_organizations_policy.deny_expensive_services.id
  target_id = aws_organizations_organizational_unit.workloads_dev.id
}

resource "aws_organizations_policy_attachment" "deny_expensive_staging" {
  policy_id = aws_organizations_policy.deny_expensive_services.id
  target_id = aws_organizations_organizational_unit.workloads_staging.id
}

# Attach RegionRestriction to all OUs
resource "aws_organizations_policy_attachment" "region_restriction_security" {
  policy_id = aws_organizations_policy.enforce_region_restriction.id
  target_id = aws_organizations_organizational_unit.security.id
}

resource "aws_organizations_policy_attachment" "region_restriction_shared" {
  policy_id = aws_organizations_policy.enforce_region_restriction.id
  target_id = aws_organizations_organizational_unit.shared_services.id
}

resource "aws_organizations_policy_attachment" "region_restriction_workloads" {
  policy_id = aws_organizations_policy.enforce_region_restriction.id
  target_id = aws_organizations_organizational_unit.workloads.id
}

# Attach MandatoryTags to all workload environments
resource "aws_organizations_policy_attachment" "require_tags_dev" {
  policy_id = aws_organizations_policy.require_mandatory_tags.id
  target_id = aws_organizations_organizational_unit.workloads_dev.id
}

resource "aws_organizations_policy_attachment" "require_tags_staging" {
  policy_id = aws_organizations_policy.require_mandatory_tags.id
  target_id = aws_organizations_organizational_unit.workloads_staging.id
}

resource "aws_organizations_policy_attachment" "require_tags_prod" {
  policy_id = aws_organizations_policy.require_mandatory_tags.id
  target_id = aws_organizations_organizational_unit.workloads_prod.id
}

# ===========================================
# OUTPUTS
# ===========================================

output "organization_id" {
  description = "AWS Organization ID"
  value       = data.aws_organizations_organization.current.id
}

output "organization_root_id" {
  description = "AWS Organization Root ID"
  value       = data.aws_organizations_organization.current.roots[0].id
}

output "security_ou_id" {
  description = "Security OU ID"
  value       = aws_organizations_organizational_unit.security.id
}

output "shared_services_ou_id" {
  description = "Shared Services OU ID"
  value       = aws_organizations_organizational_unit.shared_services.id
}

output "workloads_ou_id" {
  description = "Workloads OU ID"
  value       = aws_organizations_organizational_unit.workloads.id
}

output "workloads_dev_ou_id" {
  description = "Dev OU ID"
  value       = aws_organizations_organizational_unit.workloads_dev.id
}

output "workloads_staging_ou_id" {
  description = "Staging OU ID"
  value       = aws_organizations_organizational_unit.workloads_staging.id
}

output "workloads_prod_ou_id" {
  description = "Prod OU ID"
  value       = aws_organizations_organizational_unit.workloads_prod.id
}
