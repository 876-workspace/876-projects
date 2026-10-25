-- Use an explicit short name rather than PostgreSQL identifier truncation.
ALTER INDEX IF EXISTS projects_docs_publication_batches_tenant_id_project_id_batch_id
RENAME TO docs_publication_batch_scope_key;
