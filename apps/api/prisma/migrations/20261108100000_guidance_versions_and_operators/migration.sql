-- Additive only: existing artifacts, revisions, audits and exposures are untouched.
ALTER TABLE "guidance_audits"
  ADD COLUMN "service_app_id" TEXT,
  ADD COLUMN "operator_id" TEXT,
  ADD COLUMN "operator_name" TEXT;

UPDATE "guidance_audits"
SET "service_app_id" = "actor_id"
WHERE "service_app_id" IS NULL;

CREATE TABLE "guidance_versions" (
  "scope_key" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 0,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "guidance_versions_pkey" PRIMARY KEY ("scope_key")
);

-- Start each counter at the number of releases already recorded so it never moves backwards.
INSERT INTO "guidance_versions" ("scope_key", "version", "updated_at")
SELECT
  CASE WHEN a."organization_id" IS NULL THEN 'system' ELSE 'organization:' || a."organization_id" END,
  COUNT(*)::INTEGER,
  EXTRACT(EPOCH FROM NOW())::BIGINT
FROM "guidance_audits" au
JOIN "guidance_artifacts" a ON a."id" = au."guidance_id"
WHERE au."action" IN ('publish-canary', 'promote-stable', 'rollback', 'retire')
GROUP BY 1
ON CONFLICT ("scope_key") DO NOTHING;
