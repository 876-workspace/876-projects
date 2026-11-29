-- Restores SQL-only covering indexes dropped by the live-DB diff in
-- 20261017012125_docs_domain. These indexes are intentional drift: the Prisma
-- schema cannot or does not declare them (see the time.prisma note on
-- SQL-only backstops), so any from-database diff proposes their removal.
-- They are recreated here and must be preserved by future migrations.
-- See PROJ-766 M1 closeout for the authoring lesson: derive migration SQL
-- from migration history, never from the live database.

CREATE INDEX "projects_iclients_org_idx" ON "projects_integration_clients"("organization_id");

-- Cover the approval-filtered entry lists and the invoice period scan
-- (tenant + approval + started_at range).
CREATE INDEX "projects_time_entries_tenant_approval_start_idx" ON "projects_time_entries"("tenant_id", "approval_status", "started_at");

-- Cover the timesheet list filter (tenant + user + status).
CREATE INDEX "projects_timesheets_tenant_user_status_idx" ON "projects_timesheets"("tenant_id", "user_id", "status");
