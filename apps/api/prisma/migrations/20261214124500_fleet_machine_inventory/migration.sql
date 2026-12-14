ALTER TABLE projects_machines
  ADD COLUMN operating_system TEXT,
  ADD COLUMN operating_system_version TEXT,
  ADD COLUMN architecture TEXT,
  ADD COLUMN kernel_release TEXT,
  ADD COLUMN cpu_model TEXT,
  ADD COLUMN cpu_count INTEGER,
  ADD COLUMN memory_bytes BIGINT,
  ADD COLUMN disk_total_bytes BIGINT,
  ADD COLUMN disk_available_bytes BIGINT,
  ADD COLUMN harness_inventory_at BIGINT;

UPDATE projects_machines SET
  operating_system = CASE WHEN jsonb_typeof(facts->'os') = 'string' THEN facts->>'os' END,
  operating_system_version = CASE WHEN jsonb_typeof(facts->'osVersion') = 'string' THEN facts->>'osVersion' END,
  architecture = CASE WHEN jsonb_typeof(facts->'arch') = 'string' THEN facts->>'arch' END,
  kernel_release = CASE WHEN jsonb_typeof(facts->'kernel') = 'string' THEN facts->>'kernel' END,
  cpu_model = CASE WHEN jsonb_typeof(facts->'cpuModel') = 'string' THEN facts->>'cpuModel' END,
  cpu_count = CASE WHEN facts->>'cpuCount' ~ '^[0-9]{1,9}$' THEN (facts->>'cpuCount')::integer END,
  memory_bytes = CASE WHEN facts->>'totalMemoryBytes' ~ '^[0-9]{1,18}$' THEN (facts->>'totalMemoryBytes')::bigint END,
  disk_total_bytes = CASE WHEN COALESCE(snapshot->>'diskTotalBytes', facts->>'diskTotalBytes') ~ '^[0-9]{1,18}$'
    THEN COALESCE(snapshot->>'diskTotalBytes', facts->>'diskTotalBytes')::bigint END,
  disk_available_bytes = CASE WHEN COALESCE(snapshot->>'diskFreeBytes', facts->>'diskFreeBytes') ~ '^[0-9]{1,18}$'
    THEN COALESCE(snapshot->>'diskFreeBytes', facts->>'diskFreeBytes')::bigint END
WHERE facts IS NOT NULL OR snapshot IS NOT NULL;

CREATE TABLE projects_harness_installations (
  tenant_id TEXT NOT NULL,
  machine_id TEXT NOT NULL,
  id TEXT NOT NULL,
  harness_key TEXT NOT NULL,
  binary_name TEXT NOT NULL,
  binary_path TEXT NOT NULL,
  version TEXT,
  mcp_state TEXT,
  hooks_state TEXT,
  check_result TEXT NOT NULL,
  source TEXT NOT NULL,
  last_seen_at BIGINT NOT NULL,
  removed_at BIGINT,
  PRIMARY KEY (tenant_id, machine_id, id),
  CONSTRAINT harness_installations_mcp_state_check
    CHECK (mcp_state IS NULL OR mcp_state IN ('configured', 'not-configured', 'unknown')),
  CONSTRAINT harness_installations_hooks_state_check
    CHECK (hooks_state IS NULL OR hooks_state IN ('configured', 'not-configured', 'unknown')),
  CONSTRAINT harness_installations_identity_key UNIQUE (tenant_id, machine_id, harness_key, id),
  CONSTRAINT harness_installations_machine_fkey FOREIGN KEY (tenant_id, machine_id)
    REFERENCES projects_machines (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX harness_installations_active_idx
  ON projects_harness_installations (tenant_id, machine_id, removed_at, harness_key);

ALTER TABLE projects_account_instances ADD COLUMN harness_installation_id TEXT;
ALTER TABLE projects_account_instances ADD CONSTRAINT account_installations_harness_fkey
  FOREIGN KEY (tenant_id, machine_id, harness_key, harness_installation_id)
  REFERENCES projects_harness_installations (tenant_id, machine_id, harness_key, id);
CREATE INDEX account_installations_harness_idx
  ON projects_account_instances (tenant_id, machine_id, harness_key, harness_installation_id);
