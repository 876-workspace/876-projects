-- Store every coding tool under its catalog key (D06): launch names,
-- binaries and casing that older writers sent become the one key the
-- catalog uses. Unknown names are only lowered. Session references
-- (`agy:<id>`, `claude-code:<id>`) are not touched.

CREATE TEMPORARY TABLE "harness_catalog_keys" ("name" TEXT PRIMARY KEY, "key" TEXT NOT NULL);
INSERT INTO "harness_catalog_keys" ("name", "key") VALUES
  ('claude', 'claude-code'),
  ('codex', 'codex-cli'),
  ('agy', 'antigravity'),
  ('muse', 'muse-code'),
  ('cursor-agent', 'cursor'),
  ('copilot', 'github-copilot'),
  ('qwen', 'qwen-code'),
  ('kimi', 'kimi-code'),
  ('kiro-cli', 'kiro'),
  ('droid', 'factory-droid'),
  ('grok', 'grok-build'),
  ('hermes', 'hermes-agent'),
  ('q', 'amazon-q-developer'),
  ('kilo', 'kilo-code'),
  ('warp', 'warp-agent'),
  ('oz', 'warp-agent'),
  ('warp-cli', 'warp-agent');

UPDATE "projects_executions" AS t
SET "harness_key" = COALESCE(m."key", lower(t."harness_key"))
FROM (SELECT DISTINCT "harness_key" AS "value" FROM "projects_executions" WHERE "harness_key" IS NOT NULL) AS v
LEFT JOIN "harness_catalog_keys" AS m ON m."name" = lower(v."value")
WHERE t."harness_key" = v."value"
  AND t."harness_key" IS DISTINCT FROM COALESCE(m."key", lower(v."value"));

UPDATE "projects_harness_sessions" AS t
SET "harness_key" = COALESCE(m."key", lower(t."harness_key"))
FROM (SELECT DISTINCT "harness_key" AS "value" FROM "projects_harness_sessions" WHERE "harness_key" IS NOT NULL) AS v
LEFT JOIN "harness_catalog_keys" AS m ON m."name" = lower(v."value")
WHERE t."harness_key" = v."value"
  AND t."harness_key" IS DISTINCT FROM COALESCE(m."key", lower(v."value"));

UPDATE "projects_execution_runtime_bindings" AS t
SET "harness" = COALESCE(m."key", lower(t."harness"))
FROM (SELECT DISTINCT "harness" AS "value" FROM "projects_execution_runtime_bindings" WHERE "harness" IS NOT NULL) AS v
LEFT JOIN "harness_catalog_keys" AS m ON m."name" = lower(v."value")
WHERE t."harness" = v."value"
  AND t."harness" IS DISTINCT FROM COALESCE(m."key", lower(v."value"));

UPDATE "projects_execution_launch_provenance" AS t
SET "requested_harness" = COALESCE(m."key", lower(t."requested_harness"))
FROM (SELECT DISTINCT "requested_harness" AS "value" FROM "projects_execution_launch_provenance" WHERE "requested_harness" IS NOT NULL) AS v
LEFT JOIN "harness_catalog_keys" AS m ON m."name" = lower(v."value")
WHERE t."requested_harness" = v."value"
  AND t."requested_harness" IS DISTINCT FROM COALESCE(m."key", lower(v."value"));

UPDATE "projects_execution_launch_provenance" AS t
SET "resolved_harness" = COALESCE(m."key", lower(t."resolved_harness"))
FROM (SELECT DISTINCT "resolved_harness" AS "value" FROM "projects_execution_launch_provenance" WHERE "resolved_harness" IS NOT NULL) AS v
LEFT JOIN "harness_catalog_keys" AS m ON m."name" = lower(v."value")
WHERE t."resolved_harness" = v."value"
  AND t."resolved_harness" IS DISTINCT FROM COALESCE(m."key", lower(v."value"));

UPDATE "projects_run_dispatch_attempts" AS t
SET "harness" = COALESCE(m."key", lower(t."harness"))
FROM (SELECT DISTINCT "harness" AS "value" FROM "projects_run_dispatch_attempts") AS v
LEFT JOIN "harness_catalog_keys" AS m ON m."name" = lower(v."value")
WHERE t."harness" = v."value"
  AND t."harness" IS DISTINCT FROM COALESCE(m."key", lower(v."value"));

-- Observers are unique per (tenant, tool, external session, adapter). Where
-- an observer under the new name already exists, the old row keeps its name.
UPDATE "projects_runtime_observer_instances" AS t
SET "harness_key" = COALESCE(m."key", lower(t."harness_key"))
FROM (SELECT DISTINCT "harness_key" AS "value" FROM "projects_runtime_observer_instances") AS v
LEFT JOIN "harness_catalog_keys" AS m ON m."name" = lower(v."value")
WHERE t."harness_key" = v."value"
  AND t."harness_key" IS DISTINCT FROM COALESCE(m."key", lower(v."value"))
  AND NOT EXISTS (
    SELECT 1 FROM "projects_runtime_observer_instances" AS other
    WHERE other."tenant_id" = t."tenant_id"
      AND other."harness_key" = COALESCE(m."key", lower(v."value"))
      AND other."external_session_id" = t."external_session_id"
      AND other."adapter_instance_id" = t."adapter_instance_id"
  );

DROP TABLE "harness_catalog_keys";

-- A session that moves to another project keeps its observer; events it
-- sent before the move name the old project and stay accepted.
ALTER TABLE "projects_runtime_observer_instances" ADD COLUMN "moved_from_project_id" TEXT;
