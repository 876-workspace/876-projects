-- Typed preference overrides scoped to organization, team or project.
CREATE TABLE "preference_values" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "scope_type" TEXT NOT NULL,
  "scope_id" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "updated_by" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "preference_values_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "preference_values_scope_type_check"
    CHECK ("scope_type" IN ('organization', 'team', 'project'))
);

CREATE UNIQUE INDEX "preference_values_organization_id_key_scope_type_scope_id_key"
  ON "preference_values"("organization_id", "key", "scope_type", "scope_id");
CREATE INDEX "preference_values_organization_id_scope_type_scope_id_idx"
  ON "preference_values"("organization_id", "scope_type", "scope_id");
