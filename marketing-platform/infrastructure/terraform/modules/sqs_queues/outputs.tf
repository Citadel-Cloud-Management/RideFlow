################################################################################
# SQS Queues Module - Outputs
# Marketing Platform Queue Information
################################################################################

#------------------------------------------------------------------------------
# Queue ARNs
#------------------------------------------------------------------------------

output "queue_arns" {
  description = "Map of queue names to their ARNs"
  value = merge(
    { for k, v in aws_sqs_queue.standard : k => v.arn },
    { for k, v in aws_sqs_queue.fifo : k => v.arn }
  )
}

output "queue_arns_list" {
  description = "List of all queue ARNs (for IAM policies)"
  value = concat(
    [for q in aws_sqs_queue.standard : q.arn],
    [for q in aws_sqs_queue.fifo : q.arn]
  )
}

#------------------------------------------------------------------------------
# Queue URLs
#------------------------------------------------------------------------------

output "queue_urls" {
  description = "Map of queue names to their URLs"
  value = merge(
    { for k, v in aws_sqs_queue.standard : k => v.url },
    { for k, v in aws_sqs_queue.fifo : k => v.url }
  )
}

#------------------------------------------------------------------------------
# Dead Letter Queue ARNs
#------------------------------------------------------------------------------

output "dlq_arns" {
  description = "Map of queue names to their dead letter queue ARNs"
  value = merge(
    { for k, v in aws_sqs_queue.dlq_standard : k => v.arn },
    { for k, v in aws_sqs_queue.dlq_fifo : k => v.arn }
  )
}

output "dlq_arns_list" {
  description = "List of all dead letter queue ARNs (for IAM policies)"
  value = concat(
    [for q in aws_sqs_queue.dlq_standard : q.arn],
    [for q in aws_sqs_queue.dlq_fifo : q.arn]
  )
}

#------------------------------------------------------------------------------
# Dead Letter Queue URLs
#------------------------------------------------------------------------------

output "dlq_urls" {
  description = "Map of queue names to their dead letter queue URLs"
  value = merge(
    { for k, v in aws_sqs_queue.dlq_standard : k => v.url },
    { for k, v in aws_sqs_queue.dlq_fifo : k => v.url }
  )
}

#------------------------------------------------------------------------------
# Queue Names
#------------------------------------------------------------------------------

output "queue_names" {
  description = "Map of logical queue names to actual AWS queue names"
  value = merge(
    { for k, v in aws_sqs_queue.standard : k => v.name },
    { for k, v in aws_sqs_queue.fifo : k => v.name }
  )
}

output "dlq_names" {
  description = "Map of logical queue names to actual AWS DLQ names"
  value = merge(
    { for k, v in aws_sqs_queue.dlq_standard : k => v.name },
    { for k, v in aws_sqs_queue.dlq_fifo : k => v.name }
  )
}

#------------------------------------------------------------------------------
# Individual Queue Outputs (for direct reference)
#------------------------------------------------------------------------------

output "standard_queues" {
  description = "Details of all standard queues"
  value = {
    for k, v in aws_sqs_queue.standard : k => {
      arn                        = v.arn
      url                        = v.url
      name                       = v.name
      visibility_timeout_seconds = v.visibility_timeout_seconds
      message_retention_seconds  = v.message_retention_seconds
    }
  }
}

output "fifo_queues" {
  description = "Details of all FIFO queues"
  value = {
    for k, v in aws_sqs_queue.fifo : k => {
      arn                        = v.arn
      url                        = v.url
      name                       = v.name
      visibility_timeout_seconds = v.visibility_timeout_seconds
      message_retention_seconds  = v.message_retention_seconds
      fifo_queue                 = v.fifo_queue
    }
  }
}

#------------------------------------------------------------------------------
# All Queues Combined (for iteration)
#------------------------------------------------------------------------------

output "all_queues" {
  description = "Combined map of all queues with their details"
  value = merge(
    {
      for k, v in aws_sqs_queue.standard : k => {
        arn                        = v.arn
        url                        = v.url
        name                       = v.name
        type                       = "standard"
        visibility_timeout_seconds = v.visibility_timeout_seconds
        message_retention_seconds  = v.message_retention_seconds
        dlq_arn                    = lookup(aws_sqs_queue.dlq_standard, k, null) != null ? aws_sqs_queue.dlq_standard[k].arn : null
        dlq_url                    = lookup(aws_sqs_queue.dlq_standard, k, null) != null ? aws_sqs_queue.dlq_standard[k].url : null
      }
    },
    {
      for k, v in aws_sqs_queue.fifo : k => {
        arn                        = v.arn
        url                        = v.url
        name                       = v.name
        type                       = "fifo"
        visibility_timeout_seconds = v.visibility_timeout_seconds
        message_retention_seconds  = v.message_retention_seconds
        dlq_arn                    = lookup(aws_sqs_queue.dlq_fifo, k, null) != null ? aws_sqs_queue.dlq_fifo[k].arn : null
        dlq_url                    = lookup(aws_sqs_queue.dlq_fifo, k, null) != null ? aws_sqs_queue.dlq_fifo[k].url : null
      }
    }
  )
}

#------------------------------------------------------------------------------
# IAM Policy Documents (for convenience)
#------------------------------------------------------------------------------

output "queue_send_policy_arns" {
  description = "ARN patterns for IAM SendMessage permissions (includes both queues and DLQs)"
  value = concat(
    [for q in aws_sqs_queue.standard : q.arn],
    [for q in aws_sqs_queue.fifo : q.arn],
    [for q in aws_sqs_queue.dlq_standard : q.arn],
    [for q in aws_sqs_queue.dlq_fifo : q.arn]
  )
}

output "queue_receive_policy_arns" {
  description = "ARN patterns for IAM ReceiveMessage permissions"
  value = concat(
    [for q in aws_sqs_queue.standard : q.arn],
    [for q in aws_sqs_queue.fifo : q.arn]
  )
}

#------------------------------------------------------------------------------
# Summary Information
#------------------------------------------------------------------------------

output "summary" {
  description = "Summary of created queues"
  value = {
    total_queues     = length(aws_sqs_queue.standard) + length(aws_sqs_queue.fifo)
    standard_count   = length(aws_sqs_queue.standard)
    fifo_count       = length(aws_sqs_queue.fifo)
    dlq_count        = length(aws_sqs_queue.dlq_standard) + length(aws_sqs_queue.dlq_fifo)
    encrypted        = var.kms_key_arn != null ? "KMS" : "SQS-managed"
    region           = data.aws_region.current.name
    account_id       = data.aws_caller_identity.current.account_id
  }
}
