ALTER TABLE "projects_delegation_access_requests"
  ADD CONSTRAINT "projects_delegation_access_requests_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
