# =============================================================================
# Axiom - Terraform Outputs
# =============================================================================

# -----------------------------------------------------------------------------
# Compartment
# -----------------------------------------------------------------------------

output "compartment_id" {
  description = "OCID of the Axiom compartment"
  value       = oci_identity_compartment.axiom.id
}

# -----------------------------------------------------------------------------
# OKE Cluster
# -----------------------------------------------------------------------------

output "cluster_id" {
  description = "OCID of the OKE cluster"
  value       = oci_containerengine_cluster.axiom_oke.id
}

output "cluster_endpoint" {
  description = "Kubernetes API endpoint for the OKE cluster"
  value       = oci_containerengine_cluster.axiom_oke.endpoints[0].kubernetes
}

output "cluster_name" {
  description = "Name of the OKE cluster"
  value       = oci_containerengine_cluster.axiom_oke.name
}

output "app_node_pool_id" {
  description = "OCID of the application node pool"
  value       = oci_containerengine_node_pool.axiom_app_pool.id
}

output "gpu_node_pool_id" {
  description = "OCID of the GPU node pool"
  value       = oci_containerengine_node_pool.axiom_gpu_pool.id
}

# -----------------------------------------------------------------------------
# Database
# -----------------------------------------------------------------------------

output "db_id" {
  description = "OCID of the Autonomous Database"
  value       = oci_database_autonomous_database.axiom_db.id
}

output "db_connection_string" {
  description = "Connection string for the Autonomous Database"
  value       = oci_database_autonomous_database.axiom_db.connection_strings[0].all_connection_strings["MEDIUM"]
  sensitive   = true
}

output "db_service_console_url" {
  description = "Service console URL for the Autonomous Database"
  value       = oci_database_autonomous_database.axiom_db.service_console_url
}

# -----------------------------------------------------------------------------
# Object Storage
# -----------------------------------------------------------------------------

output "object_storage_namespace" {
  description = "Object Storage namespace"
  value       = data.oci_objectstorage_namespace.ns.namespace
}

output "documents_bucket_name" {
  description = "Name of the documents Object Storage bucket"
  value       = oci_objectstorage_bucket.axiom_documents.name
}

output "ai_models_bucket_name" {
  description = "Name of the AI models Object Storage bucket"
  value       = oci_objectstorage_bucket.axiom_ai_models.name
}

# -----------------------------------------------------------------------------
# Vault & Encryption
# -----------------------------------------------------------------------------

output "vault_id" {
  description = "OCID of the OCI Vault"
  value       = oci_kms_vault.axiom_vault.id
}

output "vault_management_endpoint" {
  description = "Management endpoint of the OCI Vault"
  value       = oci_kms_vault.axiom_vault.management_endpoint
}

output "vault_crypto_endpoint" {
  description = "Crypto endpoint of the OCI Vault"
  value       = oci_kms_vault.axiom_vault.crypto_endpoint
}

output "db_encryption_key_id" {
  description = "OCID of the database encryption key"
  value       = oci_kms_key.axiom_db_key.id
}

output "storage_encryption_key_id" {
  description = "OCID of the storage encryption key"
  value       = oci_kms_key.axiom_storage_key.id
}

# -----------------------------------------------------------------------------
# Networking
# -----------------------------------------------------------------------------

output "vcn_id" {
  description = "OCID of the VCN"
  value       = oci_core_vcn.axiom_vcn.id
}

output "public_subnet_id" {
  description = "OCID of the public subnet"
  value       = oci_core_subnet.public_subnet.id
}

output "private_app_subnet_id" {
  description = "OCID of the private application subnet"
  value       = oci_core_subnet.private_subnet_app.id
}

output "private_db_subnet_id" {
  description = "OCID of the private database subnet"
  value       = oci_core_subnet.private_subnet_db.id
}

# -----------------------------------------------------------------------------
# Kubeconfig Helper
# -----------------------------------------------------------------------------

output "kubeconfig_command" {
  description = "Command to configure kubectl for the OKE cluster"
  value       = "oci ce cluster create-kubeconfig --cluster-id ${oci_containerengine_cluster.axiom_oke.id} --file $HOME/.kube/config --region ${var.region} --token-version 2.0.0"
}
