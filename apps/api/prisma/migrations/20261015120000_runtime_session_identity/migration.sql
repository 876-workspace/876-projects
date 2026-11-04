-- Native session IDs are namespaced by their harness.
DROP INDEX "projects_runtime_observer_instances_tenant_id_external_sess_key";
CREATE UNIQUE INDEX "projects_runtime_observer_instances_tenant_id_harness_key_e_key"
ON "projects_runtime_observer_instances"("tenant_id", "harness_key", "external_session_id");

ALTER TABLE "projects_runtime_observer_instances" ADD COLUMN "observer_reported_stats" JSONB;
