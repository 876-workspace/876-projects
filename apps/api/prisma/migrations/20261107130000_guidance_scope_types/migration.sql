-- Preference guidance is seeded at organization scope and may be set per
-- project; the original registry only allowed system scope.
ALTER TABLE "guidance_artifacts" DROP CONSTRAINT IF EXISTS "guidance_artifacts_scope_type_check";
ALTER TABLE "guidance_artifacts" ADD CONSTRAINT "guidance_artifacts_scope_type_check"
  CHECK ("scope_type" IN ('system', 'organization', 'project'));
