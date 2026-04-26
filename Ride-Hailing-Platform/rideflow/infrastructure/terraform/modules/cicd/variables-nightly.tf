# ===========================================
# NIGHTLY BUILD CONFIGURATION VARIABLES
# ===========================================

variable "enable_nightly_builds" {
  description = "Enable nightly build trigger at 9:00 PM UTC daily"
  type        = bool
  default     = true
}
