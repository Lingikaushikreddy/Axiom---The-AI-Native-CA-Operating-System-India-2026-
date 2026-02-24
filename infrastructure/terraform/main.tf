# =============================================================================
# Axiom - The AI-Native CA Operating System
# Terraform Configuration for Oracle Cloud Infrastructure (OCI)
# Region: ap-mumbai-1 (India West)
# =============================================================================

terraform {
  required_version = ">= 1.5.0"

  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "~> 5.30"
    }
  }

  backend "s3" {
    bucket   = "axiom-terraform-state"
    key      = "production/terraform.tfstate"
    region   = "ap-mumbai-1"
    endpoint = "https://<namespace>.compat.objectstorage.ap-mumbai-1.oraclecloud.com"

    skip_region_validation      = true
    skip_credentials_validation = true
    skip_metadata_api_check     = true
    force_path_style            = true
  }
}

# -----------------------------------------------------------------------------
# Provider Configuration
# -----------------------------------------------------------------------------

provider "oci" {
  region       = var.region
  tenancy_ocid = var.tenancy_ocid
}

# -----------------------------------------------------------------------------
# Data Sources
# -----------------------------------------------------------------------------

data "oci_identity_availability_domains" "ads" {
  compartment_id = var.tenancy_ocid
}

data "oci_core_images" "oracle_linux" {
  compartment_id           = var.compartment_ocid
  operating_system         = "Oracle Linux"
  operating_system_version = "8"
  shape                    = var.node_shape
  sort_by                  = "TIMECREATED"
  sort_order               = "DESC"
}

# -----------------------------------------------------------------------------
# Compartment
# -----------------------------------------------------------------------------

resource "oci_identity_compartment" "axiom" {
  compartment_id = var.tenancy_ocid
  name           = "axiom-${var.environment}"
  description    = "Axiom AI-Native CA Operating System - ${var.environment} environment"
  enable_delete  = false

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
    "ManagedBy"   = "Terraform"
  }
}

# -----------------------------------------------------------------------------
# Networking - Virtual Cloud Network (VCN)
# -----------------------------------------------------------------------------

resource "oci_core_vcn" "axiom_vcn" {
  compartment_id = oci_identity_compartment.axiom.id
  display_name   = "axiom-vcn-${var.environment}"
  cidr_blocks    = ["10.0.0.0/16"]
  dns_label      = "axiomvcn"

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
  }
}

resource "oci_core_internet_gateway" "axiom_igw" {
  compartment_id = oci_identity_compartment.axiom.id
  vcn_id         = oci_core_vcn.axiom_vcn.id
  display_name   = "axiom-igw"
  enabled        = true
}

resource "oci_core_nat_gateway" "axiom_nat" {
  compartment_id = oci_identity_compartment.axiom.id
  vcn_id         = oci_core_vcn.axiom_vcn.id
  display_name   = "axiom-nat"
}

resource "oci_core_service_gateway" "axiom_sg" {
  compartment_id = oci_identity_compartment.axiom.id
  vcn_id         = oci_core_vcn.axiom_vcn.id
  display_name   = "axiom-service-gateway"

  services {
    service_id = data.oci_core_services.all_services.services[0].id
  }
}

data "oci_core_services" "all_services" {}

# --- Route Tables ---

resource "oci_core_route_table" "public_rt" {
  compartment_id = oci_identity_compartment.axiom.id
  vcn_id         = oci_core_vcn.axiom_vcn.id
  display_name   = "axiom-public-rt"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_internet_gateway.axiom_igw.id
  }
}

resource "oci_core_route_table" "private_rt" {
  compartment_id = oci_identity_compartment.axiom.id
  vcn_id         = oci_core_vcn.axiom_vcn.id
  display_name   = "axiom-private-rt"

  route_rules {
    destination       = "0.0.0.0/0"
    destination_type  = "CIDR_BLOCK"
    network_entity_id = oci_core_nat_gateway.axiom_nat.id
  }

  route_rules {
    destination       = data.oci_core_services.all_services.services[0].cidr_block
    destination_type  = "SERVICE_CIDR_BLOCK"
    network_entity_id = oci_core_service_gateway.axiom_sg.id
  }
}

# --- Security Lists ---

resource "oci_core_security_list" "public_sl" {
  compartment_id = oci_identity_compartment.axiom.id
  vcn_id         = oci_core_vcn.axiom_vcn.id
  display_name   = "axiom-public-sl"

  # Allow inbound HTTPS
  ingress_security_rules {
    protocol = "6" # TCP
    source   = "0.0.0.0/0"
    tcp_options {
      min = 443
      max = 443
    }
  }

  # Allow inbound HTTP (redirect to HTTPS)
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options {
      min = 80
      max = 80
    }
  }

  # Allow NodePort range for K8s services
  ingress_security_rules {
    protocol = "6"
    source   = "10.0.0.0/16"
    tcp_options {
      min = 30000
      max = 32767
    }
  }

  # Allow all egress
  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }
}

resource "oci_core_security_list" "private_sl" {
  compartment_id = oci_identity_compartment.axiom.id
  vcn_id         = oci_core_vcn.axiom_vcn.id
  display_name   = "axiom-private-sl"

  # Allow inbound from VCN
  ingress_security_rules {
    protocol = "all"
    source   = "10.0.0.0/16"
  }

  # Allow all egress (through NAT)
  egress_security_rules {
    protocol    = "all"
    destination = "0.0.0.0/0"
  }
}

# --- Subnets ---

resource "oci_core_subnet" "public_subnet" {
  compartment_id    = oci_identity_compartment.axiom.id
  vcn_id            = oci_core_vcn.axiom_vcn.id
  display_name      = "axiom-public-subnet"
  cidr_block        = "10.0.1.0/24"
  dns_label         = "axpub"
  route_table_id    = oci_core_route_table.public_rt.id
  security_list_ids = [oci_core_security_list.public_sl.id]

  prohibit_public_ip_on_vnic = false
}

resource "oci_core_subnet" "private_subnet_app" {
  compartment_id    = oci_identity_compartment.axiom.id
  vcn_id            = oci_core_vcn.axiom_vcn.id
  display_name      = "axiom-private-app-subnet"
  cidr_block        = "10.0.10.0/24"
  dns_label         = "axapp"
  route_table_id    = oci_core_route_table.private_rt.id
  security_list_ids = [oci_core_security_list.private_sl.id]

  prohibit_public_ip_on_vnic = true
}

resource "oci_core_subnet" "private_subnet_db" {
  compartment_id    = oci_identity_compartment.axiom.id
  vcn_id            = oci_core_vcn.axiom_vcn.id
  display_name      = "axiom-private-db-subnet"
  cidr_block        = "10.0.20.0/24"
  dns_label         = "axdb"
  route_table_id    = oci_core_route_table.private_rt.id
  security_list_ids = [oci_core_security_list.private_sl.id]

  prohibit_public_ip_on_vnic = true
}

# -----------------------------------------------------------------------------
# Oracle Kubernetes Engine (OKE) Cluster
# -----------------------------------------------------------------------------

resource "oci_containerengine_cluster" "axiom_oke" {
  compartment_id = oci_identity_compartment.axiom.id
  name           = var.cluster_name
  vcn_id         = oci_core_vcn.axiom_vcn.id

  kubernetes_version = var.kubernetes_version

  endpoint_config {
    is_public_ip_enabled = true
    subnet_id            = oci_core_subnet.public_subnet.id
  }

  options {
    service_lb_subnet_ids = [oci_core_subnet.public_subnet.id]

    admission_controller_options {
      is_pod_security_policy_enabled = false
    }

    kubernetes_network_config {
      pods_cidr     = "10.244.0.0/16"
      services_cidr = "10.96.0.0/16"
    }
  }

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
  }
}

resource "oci_containerengine_node_pool" "axiom_app_pool" {
  compartment_id     = oci_identity_compartment.axiom.id
  cluster_id         = oci_containerengine_cluster.axiom_oke.id
  name               = "axiom-app-pool"
  kubernetes_version = var.kubernetes_version
  node_shape         = var.node_shape

  node_shape_config {
    memory_in_gbs = var.node_memory_gbs
    ocpus         = var.node_ocpus
  }

  node_config_details {
    size = var.node_count

    placement_configs {
      availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
      subnet_id           = oci_core_subnet.private_subnet_app.id
    }
  }

  node_source_details {
    source_type = "IMAGE"
    image_id    = data.oci_core_images.oracle_linux.images[0].id
  }

  initial_node_labels {
    key   = "app"
    value = "axiom"
  }

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
    "NodePool"    = "application"
  }
}

# GPU node pool for AI/OCR workloads
resource "oci_containerengine_node_pool" "axiom_gpu_pool" {
  compartment_id     = oci_identity_compartment.axiom.id
  cluster_id         = oci_containerengine_cluster.axiom_oke.id
  name               = "axiom-gpu-pool"
  kubernetes_version = var.kubernetes_version
  node_shape         = var.gpu_node_shape

  node_shape_config {
    memory_in_gbs = 64
    ocpus         = 8
  }

  node_config_details {
    size = var.gpu_node_count

    placement_configs {
      availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
      subnet_id           = oci_core_subnet.private_subnet_app.id
    }
  }

  node_source_details {
    source_type = "IMAGE"
    image_id    = data.oci_core_images.oracle_linux.images[0].id
  }

  initial_node_labels {
    key   = "workload"
    value = "gpu"
  }

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
    "NodePool"    = "gpu"
  }
}

# -----------------------------------------------------------------------------
# Autonomous Database (PostgreSQL Compatible)
# -----------------------------------------------------------------------------

resource "oci_database_autonomous_database" "axiom_db" {
  compartment_id = oci_identity_compartment.axiom.id
  display_name   = var.db_name
  db_name        = replace(var.db_name, "-", "")

  db_workload                = "OLTP"
  is_free_tier               = false
  cpu_core_count             = var.db_cpu_core_count
  data_storage_size_in_tbs   = var.db_storage_tbs
  admin_password             = var.db_admin_password
  is_auto_scaling_enabled    = true
  is_mtls_connection_required = true

  # Private endpoint in DB subnet
  subnet_id = oci_core_subnet.private_subnet_db.id

  # Encryption with OCI Vault
  kms_key_id = oci_kms_key.axiom_db_key.id

  whitelisted_ips = ["10.0.0.0/16"]

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
    "DataClass"   = "CONFIDENTIAL"
  }
}

# -----------------------------------------------------------------------------
# Object Storage - Document uploads, audit evidence, BRSR attachments
# -----------------------------------------------------------------------------

resource "oci_objectstorage_bucket" "axiom_documents" {
  compartment_id = oci_identity_compartment.axiom.id
  namespace      = data.oci_objectstorage_namespace.ns.namespace
  name           = "axiom-documents-${var.environment}"
  access_type    = "NoPublicAccess"

  versioning = "Enabled"

  # Server-side encryption with customer-managed key
  kms_key_id = oci_kms_key.axiom_storage_key.id

  # Lifecycle rules for cost optimization
  retention_rules {
    display_name     = "regulatory-retention"
    duration {
      time_amount = 8
      time_unit   = "YEARS"
    }
  }

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
    "DataClass"   = "CONFIDENTIAL"
  }
}

resource "oci_objectstorage_bucket" "axiom_ai_models" {
  compartment_id = oci_identity_compartment.axiom.id
  namespace      = data.oci_objectstorage_namespace.ns.namespace
  name           = "axiom-ai-models-${var.environment}"
  access_type    = "NoPublicAccess"

  versioning = "Enabled"

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
  }
}

data "oci_objectstorage_namespace" "ns" {
  compartment_id = var.tenancy_ocid
}

# -----------------------------------------------------------------------------
# OCI Vault - Secrets Management
# -----------------------------------------------------------------------------

resource "oci_kms_vault" "axiom_vault" {
  compartment_id = oci_identity_compartment.axiom.id
  display_name   = "axiom-vault-${var.environment}"
  vault_type     = "DEFAULT"

  freeform_tags = {
    "Project"     = "Axiom"
    "Environment" = var.environment
  }
}

resource "oci_kms_key" "axiom_db_key" {
  compartment_id = oci_identity_compartment.axiom.id
  display_name   = "axiom-db-encryption-key"
  management_endpoint = oci_kms_vault.axiom_vault.management_endpoint

  key_shape {
    algorithm = "AES"
    length    = 32
  }

  protection_mode = "HSM"

  freeform_tags = {
    "Project" = "Axiom"
    "Purpose" = "database-encryption"
  }
}

resource "oci_kms_key" "axiom_storage_key" {
  compartment_id = oci_identity_compartment.axiom.id
  display_name   = "axiom-storage-encryption-key"
  management_endpoint = oci_kms_vault.axiom_vault.management_endpoint

  key_shape {
    algorithm = "AES"
    length    = 32
  }

  protection_mode = "HSM"

  freeform_tags = {
    "Project" = "Axiom"
    "Purpose" = "storage-encryption"
  }
}

resource "oci_kms_key" "axiom_app_key" {
  compartment_id = oci_identity_compartment.axiom.id
  display_name   = "axiom-app-encryption-key"
  management_endpoint = oci_kms_vault.axiom_vault.management_endpoint

  key_shape {
    algorithm = "AES"
    length    = 32
  }

  protection_mode = "SOFTWARE"

  freeform_tags = {
    "Project" = "Axiom"
    "Purpose" = "application-secrets"
  }
}

# Store database credentials in vault
resource "oci_vault_secret" "db_password" {
  compartment_id = oci_identity_compartment.axiom.id
  vault_id       = oci_kms_vault.axiom_vault.id
  key_id         = oci_kms_key.axiom_app_key.id
  secret_name    = "axiom-db-password-${var.environment}"

  secret_content {
    content_type = "BASE64"
    content      = base64encode(var.db_admin_password)
  }
}

resource "oci_vault_secret" "jwt_secret" {
  compartment_id = oci_identity_compartment.axiom.id
  vault_id       = oci_kms_vault.axiom_vault.id
  key_id         = oci_kms_key.axiom_app_key.id
  secret_name    = "axiom-jwt-secret-${var.environment}"

  secret_content {
    content_type = "BASE64"
    content      = base64encode(var.jwt_secret)
  }
}
