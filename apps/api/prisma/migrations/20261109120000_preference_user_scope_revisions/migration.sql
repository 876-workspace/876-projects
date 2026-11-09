-- Preferences: user scope, revision counter and audit history.
ALTER TABLE "preference_values" DROP CONSTRAINT "preference_values_scope_type_check";
ALTER TABLE "preference_values" ADD CONSTRAINT "preference_values_scope_type_check"
  CHECK ("scope_type" IN ('organization', 'team', 'project', 'user'));
ALTER TABLE "preference_values" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "preference_audits" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "scope_type" TEXT NOT NULL,
  "scope_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previous_value" JSONB,
  "value" JSONB,
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "revision" INTEGER NOT NULL,
  "actor_user_id" TEXT,
  "actor_app_id" TEXT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "preference_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "preference_audits_action_check" CHECK ("action" IN ('set', 'clear'))
);

CREATE INDEX "preference_audits_organization_id_key_created_at_idx"
  ON "preference_audits"("organization_id", "key", "created_at");
CREATE INDEX "preference_audits_organization_id_scope_type_scope_id_idx"
  ON "preference_audits"("organization_id", "scope_type", "scope_id");
