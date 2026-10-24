-- Native task sync (run_tasks_sync) and native checklist snapshots are replaced
-- by agent sessions. The production database holds no rows for these tables.
DROP TABLE IF EXISTS "projects_run_task_sync_links" CASCADE;
DROP TABLE IF EXISTS "projects_run_task_sync_states" CASCADE;
DROP TABLE IF EXISTS "projects_native_checklist_snapshots" CASCADE;
