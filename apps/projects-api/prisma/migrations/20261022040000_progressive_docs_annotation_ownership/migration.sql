ALTER TABLE "projects_docs_error_annotations"
  ADD CONSTRAINT "projects_docs_error_annotations_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_docs_error_annotations"
  ADD CONSTRAINT "projects_docs_error_annotations_project_id_fkey"
  FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
