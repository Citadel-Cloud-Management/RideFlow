################################################################################
# OpenSearch Module Outputs
################################################################################

#------------------------------------------------------------------------------
# Domain Information
#------------------------------------------------------------------------------

output "domain_id" {
  description = "Unique identifier for the OpenSearch domain"
  value       = aws_opensearch_domain.this.domain_id
}

output "domain_arn" {
  description = "ARN of the OpenSearch domain"
  value       = aws_opensearch_domain.this.arn
}

output "domain_name" {
  description = "Name of the OpenSearch domain"
  value       = aws_opensearch_domain.this.domain_name
}

output "domain_endpoint" {
  description = "Domain-specific endpoint for submitting index, search, and data upload requests"
  value       = aws_opensearch_domain.this.endpoint
}

output "kibana_endpoint" {
  description = "Domain-specific endpoint for OpenSearch Dashboards (Kibana)"
  value       = aws_opensearch_domain.this.dashboard_endpoint
}

#------------------------------------------------------------------------------
# Security Group
#------------------------------------------------------------------------------

output "security_group_id" {
  description = "ID of the security group created for OpenSearch"
  value       = aws_security_group.opensearch.id
}

output "security_group_arn" {
  description = "ARN of the security group created for OpenSearch"
  value       = aws_security_group.opensearch.arn
}

#------------------------------------------------------------------------------
# VPC Configuration
#------------------------------------------------------------------------------

output "vpc_options" {
  description = "VPC configuration for the OpenSearch domain"
  value = {
    availability_zones = aws_opensearch_domain.this.vpc_options[0].availability_zones
    subnet_ids         = aws_opensearch_domain.this.vpc_options[0].subnet_ids
    security_group_ids = aws_opensearch_domain.this.vpc_options[0].security_group_ids
    vpc_id             = aws_opensearch_domain.this.vpc_options[0].vpc_id
  }
}

#------------------------------------------------------------------------------
# Cluster Configuration
#------------------------------------------------------------------------------

output "cluster_config" {
  description = "Cluster configuration details"
  value = {
    instance_type            = var.instance_type
    instance_count           = var.instance_count
    dedicated_master_enabled = var.dedicated_master_enabled
    zone_awareness_enabled   = var.zone_awareness
    warm_enabled             = var.warm_enabled
  }
}

#------------------------------------------------------------------------------
# CloudWatch Log Groups
#------------------------------------------------------------------------------

output "log_group_arns" {
  description = "ARNs of CloudWatch log groups for OpenSearch logs"
  value = {
    index_slow_logs      = aws_cloudwatch_log_group.opensearch_index_slow_logs.arn
    search_slow_logs     = aws_cloudwatch_log_group.opensearch_search_slow_logs.arn
    es_application_logs  = aws_cloudwatch_log_group.opensearch_es_application_logs.arn
  }
}

#------------------------------------------------------------------------------
# Connection Information
#------------------------------------------------------------------------------

output "connection_info" {
  description = "Connection information for applications"
  value = {
    https_endpoint          = "https://${aws_opensearch_domain.this.endpoint}"
    dashboards_url          = "https://${aws_opensearch_domain.this.dashboard_endpoint}/_dashboards"
    engine_version          = var.engine_version
    advanced_security       = var.advanced_security_enabled
    internal_user_database  = var.internal_user_database_enabled
  }
}

#------------------------------------------------------------------------------
# CloudWatch Alarm ARNs
#------------------------------------------------------------------------------

output "cloudwatch_alarm_arns" {
  description = "ARNs of CloudWatch alarms created for monitoring"
  value = var.create_cloudwatch_alarms ? {
    cluster_status_red   = aws_cloudwatch_metric_alarm.cluster_status_red[0].arn
    cluster_status_yellow = aws_cloudwatch_metric_alarm.cluster_status_yellow[0].arn
    free_storage_space   = aws_cloudwatch_metric_alarm.free_storage_space[0].arn
    cpu_utilization      = aws_cloudwatch_metric_alarm.cpu_utilization[0].arn
    jvm_memory_pressure  = aws_cloudwatch_metric_alarm.jvm_memory_pressure[0].arn
  } : {}
}
