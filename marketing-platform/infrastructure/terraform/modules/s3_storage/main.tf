###############################################################################
# S3 Storage Module for Marketing SaaS Platform
# AWS-native S3 bucket configuration with encryption, versioning, and lifecycle
###############################################################################

terraform {
  required_version = ">= 1.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 5.0"
    }
  }
}

# -----------------------------------------------------------------------------
# Data Sources
# -----------------------------------------------------------------------------

data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# -----------------------------------------------------------------------------
# S3 Buckets
# -----------------------------------------------------------------------------

resource "aws_s3_bucket" "this" {
  for_each = var.buckets

  bucket        = "${var.name_prefix}-${each.key}-${data.aws_caller_identity.current.account_id}"
  force_destroy = lookup(each.value, "force_destroy", false)

  tags = merge(
    var.tags,
    {
      Name        = "${var.name_prefix}-${each.key}"
      BucketType  = each.key
      Environment = lookup(var.tags, "Environment", "production")
    }
  )
}

# -----------------------------------------------------------------------------
# Server-Side Encryption with KMS
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_server_side_encryption_configuration" "this" {
  for_each = var.buckets

  bucket = aws_s3_bucket.this[each.key].id

  rule {
    apply_server_side_encryption_by_default {
      kms_master_key_id = var.kms_key_arn
      sse_algorithm     = "aws:kms"
    }
    bucket_key_enabled = true
  }
}

# -----------------------------------------------------------------------------
# Versioning Configuration
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_versioning" "this" {
  for_each = var.buckets

  bucket = aws_s3_bucket.this[each.key].id

  versioning_configuration {
    status = lookup(each.value, "versioning", true) ? "Enabled" : "Suspended"
  }
}

# -----------------------------------------------------------------------------
# Intelligent Tiering Configuration
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_intelligent_tiering_configuration" "this" {
  for_each = { for k, v in var.buckets : k => v if lookup(v, "intelligent_tiering", false) }

  bucket = aws_s3_bucket.this[each.key].id
  name   = "${var.name_prefix}-${each.key}-tiering"

  tiering {
    access_tier = "ARCHIVE_ACCESS"
    days        = lookup(each.value, "archive_access_days", 90)
  }

  tiering {
    access_tier = "DEEP_ARCHIVE_ACCESS"
    days        = lookup(each.value, "deep_archive_access_days", 180)
  }

  dynamic "filter" {
    for_each = lookup(each.value, "tiering_prefix", null) != null ? [1] : []
    content {
      prefix = each.value.tiering_prefix
    }
  }
}

# -----------------------------------------------------------------------------
# Lifecycle Rules
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_lifecycle_configuration" "this" {
  for_each = { for k, v in var.buckets : k => v if length(lookup(v, "lifecycle_rules", [])) > 0 }

  bucket = aws_s3_bucket.this[each.key].id

  dynamic "rule" {
    for_each = each.value.lifecycle_rules
    content {
      id     = rule.value.id
      status = lookup(rule.value, "enabled", true) ? "Enabled" : "Disabled"

      filter {
        prefix = lookup(rule.value, "prefix", "")
      }

      # Transition to Infrequent Access
      dynamic "transition" {
        for_each = lookup(rule.value, "transition_ia_days", null) != null ? [1] : []
        content {
          days          = rule.value.transition_ia_days
          storage_class = "STANDARD_IA"
        }
      }

      # Transition to Glacier
      dynamic "transition" {
        for_each = lookup(rule.value, "transition_glacier_days", null) != null ? [1] : []
        content {
          days          = rule.value.transition_glacier_days
          storage_class = "GLACIER"
        }
      }

      # Transition to Glacier Deep Archive
      dynamic "transition" {
        for_each = lookup(rule.value, "transition_deep_archive_days", null) != null ? [1] : []
        content {
          days          = rule.value.transition_deep_archive_days
          storage_class = "DEEP_ARCHIVE"
        }
      }

      # Expiration
      dynamic "expiration" {
        for_each = lookup(rule.value, "expiration_days", null) != null ? [1] : []
        content {
          days = rule.value.expiration_days
        }
      }

      # Noncurrent Version Expiration
      dynamic "noncurrent_version_expiration" {
        for_each = lookup(rule.value, "noncurrent_version_expiration_days", null) != null ? [1] : []
        content {
          noncurrent_days = rule.value.noncurrent_version_expiration_days
        }
      }

      # Noncurrent Version Transitions
      dynamic "noncurrent_version_transition" {
        for_each = lookup(rule.value, "noncurrent_transition_glacier_days", null) != null ? [1] : []
        content {
          noncurrent_days = rule.value.noncurrent_transition_glacier_days
          storage_class   = "GLACIER"
        }
      }

      # Abort Incomplete Multipart Upload
      dynamic "abort_incomplete_multipart_upload" {
        for_each = lookup(rule.value, "abort_incomplete_multipart_days", null) != null ? [1] : []
        content {
          days_after_initiation = rule.value.abort_incomplete_multipart_days
        }
      }
    }
  }

  depends_on = [aws_s3_bucket_versioning.this]
}

# -----------------------------------------------------------------------------
# Public Access Block - All Blocked
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_public_access_block" "this" {
  for_each = var.buckets

  bucket = aws_s3_bucket.this[each.key].id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# -----------------------------------------------------------------------------
# Bucket Ownership Controls
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_ownership_controls" "this" {
  for_each = var.buckets

  bucket = aws_s3_bucket.this[each.key].id

  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

# -----------------------------------------------------------------------------
# Bucket Policies for Secure Access
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_policy" "this" {
  for_each = var.buckets

  bucket = aws_s3_bucket.this[each.key].id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = concat(
      # Deny non-HTTPS requests
      [
        {
          Sid       = "DenyNonHTTPS"
          Effect    = "Deny"
          Principal = "*"
          Action    = "s3:*"
          Resource = [
            aws_s3_bucket.this[each.key].arn,
            "${aws_s3_bucket.this[each.key].arn}/*"
          ]
          Condition = {
            Bool = {
              "aws:SecureTransport" = "false"
            }
          }
        }
      ],
      # Deny requests without KMS encryption
      [
        {
          Sid       = "DenyUnencryptedPut"
          Effect    = "Deny"
          Principal = "*"
          Action    = "s3:PutObject"
          Resource  = "${aws_s3_bucket.this[each.key].arn}/*"
          Condition = {
            StringNotEquals = {
              "s3:x-amz-server-side-encryption" = "aws:kms"
            }
          }
        }
      ],
      # Deny requests without correct KMS key
      [
        {
          Sid       = "DenyWrongKMSKey"
          Effect    = "Deny"
          Principal = "*"
          Action    = "s3:PutObject"
          Resource  = "${aws_s3_bucket.this[each.key].arn}/*"
          Condition = {
            StringNotEquals = {
              "s3:x-amz-server-side-encryption-aws-kms-key-id" = var.kms_key_arn
            }
          }
        }
      ],
      # Allow VPC endpoint access if specified
      lookup(each.value, "vpc_endpoint_id", null) != null ? [
        {
          Sid       = "AllowVPCEndpoint"
          Effect    = "Allow"
          Principal = "*"
          Action = [
            "s3:GetObject",
            "s3:PutObject",
            "s3:ListBucket"
          ]
          Resource = [
            aws_s3_bucket.this[each.key].arn,
            "${aws_s3_bucket.this[each.key].arn}/*"
          ]
          Condition = {
            StringEquals = {
              "aws:SourceVpce" = each.value.vpc_endpoint_id
            }
          }
        }
      ] : [],
      # Logs bucket specific policy - allow AWS services to write logs
      each.key == "logs" ? [
        {
          Sid       = "AllowAWSServiceLogging"
          Effect    = "Allow"
          Principal = {
            Service = [
              "logging.s3.amazonaws.com",
              "delivery.logs.amazonaws.com"
            ]
          }
          Action   = "s3:PutObject"
          Resource = "${aws_s3_bucket.this[each.key].arn}/*"
          Condition = {
            StringEquals = {
              "aws:SourceAccount" = data.aws_caller_identity.current.account_id
            }
          }
        }
      ] : []
    )
  })

  depends_on = [aws_s3_bucket_public_access_block.this]
}

# -----------------------------------------------------------------------------
# CORS Configuration for Assets Bucket
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_cors_configuration" "assets" {
  for_each = { for k, v in var.buckets : k => v if k == "assets" || lookup(v, "enable_cors", false) }

  bucket = aws_s3_bucket.this[each.key].id

  cors_rule {
    allowed_headers = lookup(each.value, "cors_allowed_headers", ["*"])
    allowed_methods = lookup(each.value, "cors_allowed_methods", ["GET", "HEAD"])
    allowed_origins = lookup(each.value, "cors_allowed_origins", ["*"])
    expose_headers  = lookup(each.value, "cors_expose_headers", ["ETag", "Content-Length", "Content-Type"])
    max_age_seconds = lookup(each.value, "cors_max_age_seconds", 3600)
  }

  # Additional CORS rule for PUT/POST operations if needed
  dynamic "cors_rule" {
    for_each = lookup(each.value, "cors_allow_uploads", false) ? [1] : []
    content {
      allowed_headers = ["*"]
      allowed_methods = ["PUT", "POST"]
      allowed_origins = lookup(each.value, "cors_upload_origins", lookup(each.value, "cors_allowed_origins", ["*"]))
      expose_headers  = ["ETag"]
      max_age_seconds = 3600
    }
  }
}

# -----------------------------------------------------------------------------
# Server Access Logging (logs bucket logs to itself with prefix)
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_logging" "this" {
  for_each = { for k, v in var.buckets : k => v if k != "logs" && contains(keys(var.buckets), "logs") }

  bucket = aws_s3_bucket.this[each.key].id

  target_bucket = aws_s3_bucket.this["logs"].id
  target_prefix = "s3-access-logs/${each.key}/"
}

# -----------------------------------------------------------------------------
# Object Lock Configuration (for backups bucket if enabled)
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_object_lock_configuration" "backups" {
  for_each = { for k, v in var.buckets : k => v if k == "backups" && lookup(v, "object_lock_enabled", false) }

  bucket = aws_s3_bucket.this[each.key].id

  rule {
    default_retention {
      mode = lookup(each.value, "object_lock_mode", "GOVERNANCE")
      days = lookup(each.value, "object_lock_days", 30)
    }
  }
}

# -----------------------------------------------------------------------------
# Replication Configuration (for cross-region replication if enabled)
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_replication_configuration" "this" {
  for_each = { for k, v in var.buckets : k => v if lookup(v, "replication_destination_bucket_arn", null) != null }

  bucket = aws_s3_bucket.this[each.key].id
  role   = each.value.replication_role_arn

  rule {
    id     = "${each.key}-replication"
    status = "Enabled"

    filter {
      prefix = lookup(each.value, "replication_prefix", "")
    }

    destination {
      bucket        = each.value.replication_destination_bucket_arn
      storage_class = lookup(each.value, "replication_storage_class", "STANDARD")

      encryption_configuration {
        replica_kms_key_id = lookup(each.value, "replication_kms_key_arn", var.kms_key_arn)
      }
    }

    delete_marker_replication {
      status = lookup(each.value, "replicate_delete_markers", false) ? "Enabled" : "Disabled"
    }

    source_selection_criteria {
      sse_kms_encrypted_objects {
        status = "Enabled"
      }
    }
  }

  depends_on = [aws_s3_bucket_versioning.this]
}

# -----------------------------------------------------------------------------
# Metrics Configuration
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_metric" "this" {
  for_each = { for k, v in var.buckets : k => v if lookup(v, "enable_metrics", true) }

  bucket = aws_s3_bucket.this[each.key].id
  name   = "${var.name_prefix}-${each.key}-metrics"

  dynamic "filter" {
    for_each = lookup(each.value, "metrics_prefix", null) != null ? [1] : []
    content {
      prefix = each.value.metrics_prefix
    }
  }
}

# -----------------------------------------------------------------------------
# Analytics Configuration
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_analytics_configuration" "this" {
  for_each = { for k, v in var.buckets : k => v if lookup(v, "enable_analytics", false) }

  bucket = aws_s3_bucket.this[each.key].id
  name   = "${var.name_prefix}-${each.key}-analytics"

  storage_class_analysis {
    data_export {
      destination {
        s3_bucket_destination {
          bucket_arn = contains(keys(var.buckets), "analytics") ? aws_s3_bucket.this["analytics"].arn : aws_s3_bucket.this[each.key].arn
          prefix     = "analytics-export/${each.key}/"
          format     = "CSV"
        }
      }
    }
  }
}

# -----------------------------------------------------------------------------
# Inventory Configuration
# -----------------------------------------------------------------------------

resource "aws_s3_bucket_inventory" "this" {
  for_each = { for k, v in var.buckets : k => v if lookup(v, "enable_inventory", false) }

  bucket = aws_s3_bucket.this[each.key].id
  name   = "${var.name_prefix}-${each.key}-inventory"

  included_object_versions = "All"

  schedule {
    frequency = lookup(each.value, "inventory_frequency", "Weekly")
  }

  destination {
    bucket {
      format     = "CSV"
      bucket_arn = contains(keys(var.buckets), "analytics") ? aws_s3_bucket.this["analytics"].arn : aws_s3_bucket.this[each.key].arn
      prefix     = "inventory/${each.key}/"

      encryption {
        sse_kms {
          key_id = var.kms_key_arn
        }
      }
    }
  }

  optional_fields = [
    "Size",
    "LastModifiedDate",
    "StorageClass",
    "ETag",
    "IsMultipartUploaded",
    "ReplicationStatus",
    "EncryptionStatus",
    "ObjectLockRetainUntilDate",
    "ObjectLockMode",
    "ObjectLockLegalHoldStatus",
    "IntelligentTieringAccessTier"
  ]
}
