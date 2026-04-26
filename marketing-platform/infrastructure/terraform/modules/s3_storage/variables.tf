###############################################################################
# S3 Storage Module - Variables
###############################################################################

variable "name_prefix" {
  description = "Prefix for naming S3 buckets and related resources"
  type        = string

  validation {
    condition     = can(regex("^[a-z0-9][a-z0-9-]*[a-z0-9]$", var.name_prefix))
    error_message = "Name prefix must be lowercase alphanumeric with hyphens, starting and ending with alphanumeric characters."
  }
}

variable "kms_key_arn" {
  description = "ARN of the KMS key to use for server-side encryption"
  type        = string

  validation {
    condition     = can(regex("^arn:aws:kms:", var.kms_key_arn))
    error_message = "KMS key ARN must be a valid AWS KMS key ARN."
  }
}

variable "buckets" {
  description = "Map of bucket configurations. Keys are bucket types (content, assets, analytics, backups, logs)"
  type = map(object({
    # Versioning
    versioning = optional(bool, true)

    # Lifecycle Rules
    lifecycle_rules = optional(list(object({
      id                                  = string
      enabled                             = optional(bool, true)
      prefix                              = optional(string, "")
      transition_ia_days                  = optional(number)
      transition_glacier_days             = optional(number)
      transition_deep_archive_days        = optional(number)
      expiration_days                     = optional(number)
      noncurrent_version_expiration_days  = optional(number)
      noncurrent_transition_glacier_days  = optional(number)
      abort_incomplete_multipart_days     = optional(number, 7)
    })), [])

    # Intelligent Tiering
    intelligent_tiering      = optional(bool, false)
    archive_access_days      = optional(number, 90)
    deep_archive_access_days = optional(number, 180)
    tiering_prefix           = optional(string)

    # CORS Configuration (primarily for assets bucket)
    enable_cors           = optional(bool, false)
    cors_allowed_headers  = optional(list(string), ["*"])
    cors_allowed_methods  = optional(list(string), ["GET", "HEAD"])
    cors_allowed_origins  = optional(list(string), ["*"])
    cors_expose_headers   = optional(list(string), ["ETag", "Content-Length", "Content-Type"])
    cors_max_age_seconds  = optional(number, 3600)
    cors_allow_uploads    = optional(bool, false)
    cors_upload_origins   = optional(list(string))

    # Access Control
    vpc_endpoint_id = optional(string)

    # Object Lock (for backups)
    object_lock_enabled = optional(bool, false)
    object_lock_mode    = optional(string, "GOVERNANCE")
    object_lock_days    = optional(number, 30)

    # Replication
    replication_destination_bucket_arn = optional(string)
    replication_role_arn               = optional(string)
    replication_prefix                 = optional(string, "")
    replication_storage_class          = optional(string, "STANDARD")
    replication_kms_key_arn            = optional(string)
    replicate_delete_markers           = optional(bool, false)

    # Metrics and Analytics
    enable_metrics   = optional(bool, true)
    metrics_prefix   = optional(string)
    enable_analytics = optional(bool, false)
    enable_inventory = optional(bool, false)
    inventory_frequency = optional(string, "Weekly")

    # Bucket Options
    force_destroy = optional(bool, false)
  }))

  default = {
    content = {
      versioning = true
      lifecycle_rules = [
        {
          id                                 = "content-lifecycle"
          transition_ia_days                 = 90
          transition_glacier_days            = 365
          noncurrent_version_expiration_days = 90
          abort_incomplete_multipart_days    = 7
        }
      ]
      intelligent_tiering = true
    }

    assets = {
      versioning  = true
      enable_cors = true
      lifecycle_rules = [
        {
          id                                 = "assets-lifecycle"
          transition_ia_days                 = 180
          noncurrent_version_expiration_days = 30
          abort_incomplete_multipart_days    = 7
        }
      ]
    }

    analytics = {
      versioning = true
      lifecycle_rules = [
        {
          id                       = "analytics-lifecycle"
          transition_ia_days       = 30
          transition_glacier_days  = 90
          expiration_days          = 730
          abort_incomplete_multipart_days = 7
        }
      ]
      intelligent_tiering = true
      enable_analytics    = true
    }

    backups = {
      versioning = true
      lifecycle_rules = [
        {
          id                              = "backups-lifecycle"
          transition_ia_days              = 30
          transition_glacier_days         = 90
          transition_deep_archive_days    = 365
          noncurrent_version_expiration_days = 90
          abort_incomplete_multipart_days = 7
        }
      ]
      object_lock_enabled = false
      enable_inventory    = true
    }

    logs = {
      versioning = false
      lifecycle_rules = [
        {
          id                    = "logs-lifecycle"
          transition_ia_days    = 30
          transition_glacier_days = 90
          expiration_days       = 365
          abort_incomplete_multipart_days = 3
        }
      ]
    }
  }

  validation {
    condition = alltrue([
      for k, v in var.buckets : contains(["content", "assets", "analytics", "backups", "logs"], k)
    ])
    error_message = "Bucket keys must be one of: content, assets, analytics, backups, logs."
  }
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

# -----------------------------------------------------------------------------
# Optional Variables for Advanced Configuration
# -----------------------------------------------------------------------------

variable "enable_access_logging" {
  description = "Enable S3 access logging for all buckets (logs to logs bucket)"
  type        = bool
  default     = true
}

variable "default_lifecycle_abort_incomplete_days" {
  description = "Default number of days after which incomplete multipart uploads are aborted"
  type        = number
  default     = 7
}

variable "cloudfront_origin_access_identity_arn" {
  description = "ARN of CloudFront Origin Access Identity for assets bucket (if using CloudFront)"
  type        = string
  default     = null
}

variable "allowed_account_ids" {
  description = "List of AWS account IDs allowed to access the buckets (for cross-account access)"
  type        = list(string)
  default     = []
}
