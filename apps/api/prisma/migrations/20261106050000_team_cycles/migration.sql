ALTER TABLE "projects_cycles" ADD COLUMN "team_id" TEXT, ADD COLUMN "end_snapshot" JSONB;
DROP INDEX "projects_cycles_tenant_id_number_key";
CREATE UNIQUE INDEX "projects_cycles_tenant_id_team_id_number_key" ON "projects_cycles"("tenant_id", "team_id", "number");
CREATE UNIQUE INDEX "projects_cycles_legacy_number_key" ON "projects_cycles"("tenant_id", "number") WHERE "team_id" IS NULL;
ALTER TABLE "projects_cycles" ADD CONSTRAINT "projects_cycles_team_fkey" FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "projects_team_cycle_settings" (
  "tenant_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "duration_weeks" INTEGER NOT NULL DEFAULT 2 CHECK ("duration_weeks" BETWEEN 1 AND 8),
  "cooldown_weeks" INTEGER NOT NULL DEFAULT 0 CHECK ("cooldown_weeks" BETWEEN 0 AND 2),
  "start_weekday" INTEGER NOT NULL DEFAULT 1 CHECK ("start_weekday" BETWEEN 0 AND 6),
  "timezone" TEXT NOT NULL DEFAULT 'UTC',
  "upcoming_count" INTEGER NOT NULL DEFAULT 2 CHECK ("upcoming_count" BETWEEN 1 AND 6),
  "auto_add_active_issues" BOOLEAN NOT NULL DEFAULT false,
  "rollover" BOOLEAN NOT NULL DEFAULT true,
  CONSTRAINT "projects_team_cycle_settings_pkey" PRIMARY KEY ("tenant_id", "team_id"),
  CONSTRAINT "projects_team_cycle_settings_team_fkey" FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
