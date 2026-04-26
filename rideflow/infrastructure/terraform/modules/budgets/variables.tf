# ===========================================
# RideFlow Budgets Module Variables
# ===========================================

variable "resource_prefix" {
  description = "Prefix for resource naming"
  type        = string
}

variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
}

variable "tags" {
  description = "Tags to apply to all resources"
  type        = map(string)
  default     = {}
}

variable "kms_key_id" {
  description = "KMS key ID for SNS encryption"
  type        = string
  default     = ""
}

# ===========================================
# NOTIFICATION SETTINGS
# ===========================================

variable "alert_emails" {
  description = "List of email addresses for budget alerts"
  type        = list(string)
}

# ===========================================
# BUDGET AMOUNTS
# ===========================================

variable "monthly_budget" {
  description = "Total monthly budget in USD"
  type        = number
}

variable "compute_budget" {
  description = "Monthly compute (EC2/EKS) budget in USD"
  type        = number
  default     = 0
}

variable "database_budget" {
  description = "Monthly database (RDS/ElastiCache/DynamoDB) budget in USD"
  type        = number
  default     = 0
}

variable "data_transfer_budget" {
  description = "Monthly data transfer budget in USD"
  type        = number
  default     = 0
}

variable "lambda_budget" {
  description = "Monthly Lambda budget in USD (0 to skip)"
  type        = number
  default     = 0
}

variable "budget_start_date" {
  description = "Start date for budgets (format: YYYY-MM-DD_HH:MM)"
  type        = string
  default     = "2024-01-01_00:00"
}

# ===========================================
# USAGE BUDGETS
# ===========================================

variable "ec2_hours_budget" {
  description = "Monthly EC2 hours budget (0 to skip)"
  type        = number
  default     = 0
}

# ===========================================
# SAVINGS PLANS / RESERVED INSTANCES
# ===========================================

variable "enable_savings_coverage_budget" {
  description = "Enable Savings Plans coverage budget"
  type        = bool
  default     = false
}

variable "savings_coverage_threshold" {
  description = "Minimum Savings Plans coverage percentage"
  type        = number
  default     = 80
}

variable "enable_ri_utilization_budget" {
  description = "Enable Reserved Instance utilization budget"
  type        = bool
  default     = false
}

variable "ri_utilization_threshold" {
  description = "Minimum Reserved Instance utilization percentage"
  type        = number
  default     = 80
}

# ===========================================
# ANOMALY DETECTION
# ===========================================

variable "anomaly_threshold_amount" {
  description = "Dollar amount threshold for anomaly alerts"
  type        = number
  default     = 100
}

variable "anomaly_alert_frequency" {
  description = "Frequency of anomaly alerts (DAILY, IMMEDIATE, WEEKLY)"
  type        = string
  default     = "DAILY"

  validation {
    condition     = contains(["DAILY", "IMMEDIATE", "WEEKLY"], var.anomaly_alert_frequency)
    error_message = "Anomaly alert frequency must be one of: DAILY, IMMEDIATE, WEEKLY."
  }
}

# ===========================================
# AUTO-REMEDIATION
# ===========================================

variable "enable_auto_remediation" {
  description = "Enable automatic remediation actions when budget threshold is reached"
  type        = bool
  default     = false
}

variable "auto_remediation_threshold" {
  description = "Budget percentage threshold to trigger auto-remediation"
  type        = number
  default     = 100
}

variable "remediation_ec2_instances" {
  description = "List of EC2 instance IDs to stop during remediation"
  type        = list(string)
  default     = []
}
