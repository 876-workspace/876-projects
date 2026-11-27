-- Phase 4 item 6: JSON keys that queries filter on become columns (census §3).
-- Each column is filled from the JSON it replaces; the code now writes and
-- filters the column.

-- 1. Plan supersession scope: was metadata.targetType / metadata.targetId on
--    `supersedes` links. The keys leave the metadata.
ALTER TABLE "projects_plan_associations"
  ADD COLUMN "scope_target_type" TEXT,
  ADD COLUMN "scope_target_id" TEXT;
UPDATE "projects_plan_associations"
   SET "scope_target_type" = "metadata"->>'targetType',
       "scope_target_id" = "metadata"->>'targetId',
       "metadata" = "metadata" - 'targetType' - 'targetId'
 WHERE "relation" = 'supersedes' AND jsonb_typeof("metadata") = 'object';

-- 2. Automation events: payload.deliveryId (webhook retry de-duplication). The
--    payload keeps the key; rules read it.
ALTER TABLE "projects_automation_events" ADD COLUMN "delivery_id" TEXT;
UPDATE "projects_automation_events"
   SET "delivery_id" = "payload"->>'deliveryId'
 WHERE jsonb_typeof("payload") = 'object' AND jsonb_typeof("payload"->'deliveryId') = 'string';
CREATE INDEX "projects_automation_events_tenant_id_delivery_id_idx" ON "projects_automation_events"("tenant_id", "delivery_id");

-- 3. Activity events: the docs unit a refusal is about (metadata.unitKey). The
--    metadata keeps the key; it is the event payload.
ALTER TABLE "projects_activity_events" ADD COLUMN "subject_key" TEXT;
UPDATE "projects_activity_events"
   SET "subject_key" = "metadata"->>'unitKey'
 WHERE "event_type" IN ('docs.unit-refused', 'docs.unit-escalated')
   AND jsonb_typeof("metadata") = 'object' AND jsonb_typeof("metadata"->'unitKey') = 'string';

-- 4. Software entities: the module key of docs-init `area` entities
--    (attributes.moduleKey). The key leaves the attributes.
ALTER TABLE "projects_software_entities" ADD COLUMN "module_key" TEXT;
UPDATE "projects_software_entities"
   SET "module_key" = "attributes"->>'moduleKey',
       "attributes" = NULLIF("attributes" - 'moduleKey', '{}'::jsonb)
 WHERE jsonb_typeof("attributes") = 'object' AND jsonb_typeof("attributes"->'moduleKey') = 'string';
CREATE INDEX "projects_software_entities_tenant_id_project_id_module_key_idx" ON "projects_software_entities"("tenant_id", "project_id", "module_key");

-- 5. AI models: capabilities.reasoning === true (catalog filter). The capability
--    map is unchanged.
ALTER TABLE "projects_ai_models" ADD COLUMN "supports_reasoning" BOOLEAN NOT NULL DEFAULT false;
UPDATE "projects_ai_models"
   SET "supports_reasoning" = true
 WHERE jsonb_typeof("capabilities") = 'object' AND "capabilities"->'reasoning' = 'true'::jsonb;

-- 6. Verifications: toolchain.commitSha (release evidence by commit). The
--    toolchain record is unchanged.
ALTER TABLE "projects_verifications" ADD COLUMN "commit_sha" TEXT;
UPDATE "projects_verifications"
   SET "commit_sha" = "toolchain"->>'commitSha'
 WHERE jsonb_typeof("toolchain") = 'object' AND jsonb_typeof("toolchain"->'commitSha') = 'string'
   AND "toolchain"->>'commitSha' <> '';
CREATE INDEX "projects_verifications_tenant_id_commit_sha_idx" ON "projects_verifications"("tenant_id", "commit_sha");

-- 7 and 8. Runs: the pinned verification policy (tracking_policy_snapshot is
--    JSON text) and what finalization did to the Issue (from the run's
--    delivery.finalized event).
ALTER TABLE "projects_runs"
  ADD COLUMN "verification_policy" TEXT,
  ADD COLUMN "finalization_issue_lifecycle" TEXT;
UPDATE "projects_runs"
   SET "verification_policy" = "tracking_policy_snapshot"::jsonb->>'verificationPolicy'
 WHERE "tracking_policy_snapshot" IS NOT NULL
   AND jsonb_typeof("tracking_policy_snapshot"::jsonb) = 'object';
UPDATE "projects_runs" r
   SET "finalization_issue_lifecycle" = e."metadata"->'run'->'finalization'->>'issueLifecycle'
  FROM "projects_delivery_events" e
 WHERE e."tenant_id" = r."tenant_id" AND e."run_id" = r."id"
   AND e."event_type" = 'delivery.finalized'
   AND jsonb_typeof(e."metadata"->'run'->'finalization') = 'object';
