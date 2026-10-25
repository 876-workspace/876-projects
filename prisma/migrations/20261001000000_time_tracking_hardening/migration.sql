-- Harden time tracking for the unified Time backfill: status backstops and
-- covering indexes for the list filters actually used. Additive only: no
-- table redesign, no renamed columns, no changed defaults.

-- Status backstops so invalid lifecycle states fail at the database even if
-- a future writer bypasses application validation.
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_approval_chk" CHECK ("approval_status" IN ('draft', 'submitted', 'approved', 'rejected'));
ALTER TABLE "projects_timesheets" ADD CONSTRAINT "projects_timesheets_status_chk" CHECK ("status" IN ('draft', 'submitted', 'approved', 'rejected'));
ALTER TABLE "projects_timesheet_events" ADD CONSTRAINT "projects_timesheet_events_status_chk" CHECK ("from_status" IN ('draft', 'submitted', 'approved', 'rejected') AND "to_status" IN ('draft', 'submitted', 'approved', 'rejected'));

-- Duration backstop: a completed entry must carry a non-negative duration;
-- running entries keep duration_minutes NULL. The application rejects zero
-- and absurd durations; the database rejects negatives.
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_duration_chk" CHECK ("duration_minutes" IS NULL OR "duration_minutes" >= 0);

-- Window backstop: a completed entry must end at or after it starts.
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_window_chk" CHECK ("ended_at" IS NULL OR "ended_at" >= "started_at");

-- Cover the approval-filtered entry lists and the invoice period scan
-- (tenant + approval + started_at range).
CREATE INDEX "projects_time_entries_tenant_approval_start_idx" ON "projects_time_entries"("tenant_id", "approval_status", "started_at");

-- Cover the timesheet list filter (tenant + user + status).
CREATE INDEX "projects_timesheets_tenant_user_status_idx" ON "projects_timesheets"("tenant_id", "user_id", "status");
