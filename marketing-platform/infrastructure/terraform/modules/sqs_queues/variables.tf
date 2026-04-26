################################################################################
# SQS Queues Module - Variables
# Marketing Platform Queue Configuration
################################################################################

variable "name_prefix" {
  description = "Prefix for all queue names (e.g., 'marketing-prod')"
  type        = string

  validation {
    condition     = length(var.name_prefix) > 0 && length(var.name_prefix) <= 40
    error_message = "Name prefix must be between 1 and 40 characters."
  }

  validation {
    condition     = can(regex("^[a-zA-Z0-9-]+$", var.name_prefix))
    error_message = "Name prefix can only contain alphanumeric characters and hyphens."
  }
}

variable "kms_key_arn" {
  description = "ARN of KMS key for queue encryption. If null, SQS managed encryption is used."
  type        = string
  default     = null

  validation {
    condition     = var.kms_key_arn == null || can(regex("^arn:aws:kms:", var.kms_key_arn))
    error_message = "KMS key ARN must be a valid AWS KMS ARN."
  }
}

variable "queues" {
  description = <<-EOT
    Map of queue configurations. Each queue can have:
    - visibility_timeout: Time (seconds) a message is hidden after being received (default: 30)
    - message_retention: Time (seconds) to retain messages (default: 345600 / 4 days, max: 1209600 / 14 days)
    - dlq_enabled: Whether to create a dead letter queue (default: true)
    - fifo: Whether this is a FIFO queue (default: false)
    - max_receive_count: Number of receives before sending to DLQ (default: 3)
    - delay_seconds: Delay before message becomes available (default: 0)
    - max_message_size: Maximum message size in bytes (default: 262144 / 256KB)
    - receive_wait_time: Long polling wait time in seconds (default: 20)
    - content_based_deduplication: For FIFO queues, enable content-based deduplication (default: true)
    - deduplication_scope: For FIFO queues, 'messageGroup' or 'queue' (default: 'messageGroup')
    - fifo_throughput_limit: For FIFO queues, 'perQueue' or 'perMessageGroupId' (default: 'perMessageGroupId')
    - dlq_message_retention: DLQ message retention in seconds (default: 1209600 / 14 days)
    - policy_enabled: Whether to create a queue policy (default: false)
  EOT

  type = map(object({
    visibility_timeout          = optional(number, 30)
    message_retention           = optional(number, 345600)
    dlq_enabled                 = optional(bool, true)
    fifo                        = optional(bool, false)
    max_receive_count           = optional(number, 3)
    delay_seconds               = optional(number, 0)
    max_message_size            = optional(number, 262144)
    receive_wait_time           = optional(number, 20)
    content_based_deduplication = optional(bool, true)
    deduplication_scope         = optional(string, "messageGroup")
    fifo_throughput_limit       = optional(string, "perMessageGroupId")
    dlq_message_retention       = optional(number, 1209600)
    policy_enabled              = optional(bool, false)
  }))

  default = {}

  validation {
    condition = alltrue([
      for k, v in var.queues : v.visibility_timeout >= 0 && v.visibility_timeout <= 43200
    ])
    error_message = "Visibility timeout must be between 0 and 43200 seconds (12 hours)."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : v.message_retention >= 60 && v.message_retention <= 1209600
    ])
    error_message = "Message retention must be between 60 and 1209600 seconds (1 minute to 14 days)."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : v.max_receive_count >= 1 && v.max_receive_count <= 1000
    ])
    error_message = "Max receive count must be between 1 and 1000."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : v.delay_seconds >= 0 && v.delay_seconds <= 900
    ])
    error_message = "Delay seconds must be between 0 and 900 seconds (15 minutes)."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : v.max_message_size >= 1024 && v.max_message_size <= 262144
    ])
    error_message = "Max message size must be between 1024 and 262144 bytes (1KB to 256KB)."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : v.receive_wait_time >= 0 && v.receive_wait_time <= 20
    ])
    error_message = "Receive wait time must be between 0 and 20 seconds."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : contains(["messageGroup", "queue"], v.deduplication_scope)
    ])
    error_message = "Deduplication scope must be 'messageGroup' or 'queue'."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : contains(["perQueue", "perMessageGroupId"], v.fifo_throughput_limit)
    ])
    error_message = "FIFO throughput limit must be 'perQueue' or 'perMessageGroupId'."
  }

  validation {
    condition = alltrue([
      for k, v in var.queues : can(regex("^[a-zA-Z0-9-]+$", k))
    ])
    error_message = "Queue names can only contain alphanumeric characters and hyphens."
  }
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

################################################################################
# Marketing Platform Default Queue Configurations
################################################################################

# Example usage for marketing platform:
#
# queues = {
#   # SEO crawl jobs - standard queue for web crawling tasks
#   "seo-crawl" = {
#     visibility_timeout = 300    # 5 minutes for crawl processing
#     message_retention  = 604800 # 7 days
#     dlq_enabled        = true
#     max_receive_count  = 3
#   }
#
#   # Content processing - standard queue for content transformation
#   "content-processing" = {
#     visibility_timeout = 180    # 3 minutes
#     message_retention  = 345600 # 4 days
#     dlq_enabled        = true
#     max_receive_count  = 5
#   }
#
#   # Email campaigns - FIFO for ordered delivery
#   "email-campaigns" = {
#     visibility_timeout          = 60     # 1 minute
#     message_retention           = 259200 # 3 days
#     dlq_enabled                 = true
#     fifo                        = true
#     content_based_deduplication = true
#     max_receive_count           = 3
#   }
#
#   # Analytics events - high throughput standard queue
#   "analytics-events" = {
#     visibility_timeout = 30     # 30 seconds
#     message_retention  = 86400  # 1 day
#     dlq_enabled        = true
#     max_receive_count  = 5
#     receive_wait_time  = 20     # Long polling
#   }
#
#   # AI generation tasks - longer processing time
#   "ai-generation" = {
#     visibility_timeout = 600    # 10 minutes for AI processing
#     message_retention  = 345600 # 4 days
#     dlq_enabled        = true
#     max_receive_count  = 2      # Fewer retries due to cost
#   }
# }
