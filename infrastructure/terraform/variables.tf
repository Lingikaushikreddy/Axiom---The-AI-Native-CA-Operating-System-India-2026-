# =============================================================================
# Axiom - Terraform Variables
# =============================================================================

# -----------------------------------------------------------------------------
# OCI Provider
# -----------------------------------------------------------------------------

variable "region" {
  description = "OCI region for Axiom deployment"
  type        = string
  default     = "ap-mumbai-1"
}

variable "tenancy_ocid" {
  description = "OCI tenancy OCID"
  type        = string
}

variable "compartment_ocid" {
  description = "Parent compartment OCID for Axiom resources"
  type        = string
}

variable "environment" {
  description = "Deployment environment (production, staging, development)"
  type        = string
  default     = "production"

  validation {
    condition     = contains(["production", "staging", "development"], var.environment)
    error_message = "Environment must be one of: production, staging, development."
  }
}

# -----------------------------------------------------------------------------
# OKE Cluster
# -----------------------------------------------------------------------------

variable "cluster_name" {
  description = "Name for the OKE Kubernetes cluster"
  type        = string
  default     = "axiom-oke-cluster"
}

variable "kubernetes_version" {
  description = "Kubernetes version for OKE cluster"
  type        = string
  default     = "v1.29.1"
}

variable "node_count" {
  description = "Number of worker nodes in the application node pool"
  type        = number
  default     = 3

  validation {
    condition     = var.node_count >= 2 && var.node_count <= 20
    error_message = "Node count must be between 2 and 20."
  }
}

variable "node_shape" {
  description = "OCI compute shape for application worker nodes"
  type        = string
  default     = "VM.Standard.E4.Flex"
}

variable "node_ocpus" {
  description = "Number of OCPUs per application node"
  type        = number
  default     = 4
}

variable "node_memory_gbs" {
  description = "Memory in GBs per application node"
  type        = number
  default     = 32
}

variable "gpu_node_shape" {
  description = "OCI compute shape for GPU worker nodes (AI/OCR workloads)"
  type        = string
  default     = "VM.GPU.A10.1"
}

variable "gpu_node_count" {
  description = "Number of GPU worker nodes"
  type        = number
  default     = 2

  validation {
    condition     = var.gpu_node_count >= 1 && var.gpu_node_count <= 8
    error_message = "GPU node count must be between 1 and 8."
  }
}

# -----------------------------------------------------------------------------
# Autonomous Database
# -----------------------------------------------------------------------------

variable "db_name" {
  description = "Display name for the Autonomous Database instance"
  type        = string
  default     = "axiom-db"
}

variable "db_admin_password" {
  description = "Admin password for the Autonomous Database"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.db_admin_password) >= 12
    error_message = "Database admin password must be at least 12 characters."
  }
}

variable "db_cpu_core_count" {
  description = "Number of CPU cores for the Autonomous Database"
  type        = number
  default     = 2
}

variable "db_storage_tbs" {
  description = "Data storage size in terabytes for the Autonomous Database"
  type        = number
  default     = 1
}

# -----------------------------------------------------------------------------
# Application Secrets
# -----------------------------------------------------------------------------

variable "jwt_secret" {
  description = "JWT signing secret for API authentication"
  type        = string
  sensitive   = true
}

variable "aa_client_id" {
  description = "Account Aggregator client ID for RBI-licensed AA gateway"
  type        = string
  default     = ""
}

variable "aa_client_secret" {
  description = "Account Aggregator client secret"
  type        = string
  sensitive   = true
  default     = ""
}

variable "sentry_dsn" {
  description = "Sentry DSN for error tracking"
  type        = string
  default     = ""
}

# -----------------------------------------------------------------------------
# Networking
# -----------------------------------------------------------------------------

variable "vcn_cidr" {
  description = "CIDR block for the VCN"
  type        = string
  default     = "10.0.0.0/16"
}

variable "public_subnet_cidr" {
  description = "CIDR block for the public subnet"
  type        = string
  default     = "10.0.1.0/24"
}

variable "private_app_subnet_cidr" {
  description = "CIDR block for the private application subnet"
  type        = string
  default     = "10.0.10.0/24"
}

variable "private_db_subnet_cidr" {
  description = "CIDR block for the private database subnet"
  type        = string
  default     = "10.0.20.0/24"
}

# -----------------------------------------------------------------------------
# Tags
# -----------------------------------------------------------------------------

variable "additional_tags" {
  description = "Additional freeform tags to apply to all resources"
  type        = map(string)
  default     = {}
}
