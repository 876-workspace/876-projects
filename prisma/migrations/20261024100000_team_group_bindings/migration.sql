-- Team-to-Core-Group bindings. Core remains authoritative for Groups and their
-- members; Projects stores only the source relationship and reconciliation state.
CREATE TABLE "projects_team_group_bindings" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "org_group_id" TEXT NOT NULL,
    "sync_mode" TEXT NOT NULL DEFAULT 'additive',
    "on_unbind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "last_synced_at" BIGINT,
    "last_sync_status" TEXT,
    "last_sync_error" TEXT,
    "created_by_membership_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_team_group_bindings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_team_group_bindings_tenant_id_team_id_org_group_id_key"
ON "projects_team_group_bindings"("tenant_id", "team_id", "org_group_id");

CREATE INDEX "projects_team_group_bindings_tenant_id_org_group_id_status_idx"
ON "projects_team_group_bindings"("tenant_id", "org_group_id", "status");

CREATE INDEX "projects_team_group_bindings_tenant_id_team_id_status_idx"
ON "projects_team_group_bindings"("tenant_id", "team_id", "status");

ALTER TABLE "projects_team_group_bindings"
ADD CONSTRAINT "projects_team_group_bindings_tenant_id_team_id_fkey"
FOREIGN KEY ("tenant_id", "team_id")
REFERENCES "projects_teams"("tenant_id", "id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_team_group_bindings"
ADD CONSTRAINT "projects_team_group_bindings_sync_mode_check"
CHECK ("sync_mode" = 'additive');

ALTER TABLE "projects_team_group_bindings"
ADD CONSTRAINT "projects_team_group_bindings_on_unbind_check"
CHECK ("on_unbind" IN ('remove_group_sourced', 'convert_to_direct'));

ALTER TABLE "projects_team_group_bindings"
ADD CONSTRAINT "projects_team_group_bindings_status_check"
CHECK ("status" IN ('active', 'paused'));

ALTER TABLE "projects_team_group_bindings"
ADD CONSTRAINT "projects_team_group_bindings_last_sync_status_check"
CHECK ("last_sync_status" IS NULL OR "last_sync_status" IN ('success', 'failed'));
