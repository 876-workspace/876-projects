-- Remove launch profiles from stored data (D09, D10, PROJ-360).
--
-- Launches name a model, effort, harness and account, so executions no longer
-- record a profile, and organization routing policies no longer name profiles.

ALTER TABLE "projects_executions" DROP COLUMN "raw_profile";

UPDATE "projects_tenants"
SET "agent_routing_policy" = "agent_routing_policy" - 'profilesByRole'
WHERE "agent_routing_policy" -> 'profilesByRole' IS NOT NULL;
