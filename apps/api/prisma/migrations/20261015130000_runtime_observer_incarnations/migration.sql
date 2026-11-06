ALTER TABLE "projects_runtime_observer_instances" ADD COLUMN "adapter_instance_id" TEXT;
UPDATE "projects_runtime_observer_instances" SET "adapter_instance_id" = "id";
ALTER TABLE "projects_runtime_observer_instances" ALTER COLUMN "adapter_instance_id" SET NOT NULL;
DROP INDEX "projects_runtime_observer_instances_tenant_id_harness_key_e_key";
CREATE UNIQUE INDEX "runtime_observer_native_adapter_key" ON "projects_runtime_observer_instances"
  ("tenant_id", "harness_key", "external_session_id", "adapter_instance_id");
