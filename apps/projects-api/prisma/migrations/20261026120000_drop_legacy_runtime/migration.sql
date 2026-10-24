-- Native task mirrors, guard admission and legacy Docs storage are superseded.
DROP TABLE IF EXISTS "projects_run_task_sync_links" CASCADE;
DROP TABLE IF EXISTS "projects_run_task_sync_states" CASCADE;
DROP TABLE IF EXISTS "projects_native_checklist_snapshots" CASCADE;

-- Legacy admission and guard evidence is replaced by agent sessions.
DROP TABLE IF EXISTS "projects_runtime_admission_evidence" CASCADE;
DROP TABLE IF EXISTS "projects_runtime_admission_segments" CASCADE;
DROP TABLE IF EXISTS "projects_runtime_harness_certifications" CASCADE;
DROP TABLE IF EXISTS "projects_runtime_commit_attestations" CASCADE;
DROP TABLE IF EXISTS "projects_runtime_commit_provenance" CASCADE;
DROP TABLE IF EXISTS "projects_docs_area_sessions" CASCADE;
DROP TABLE IF EXISTS "projects_docs_reflex_states" CASCADE;
DROP TABLE IF EXISTS "projects_docs_obligations" CASCADE;
DROP TABLE IF EXISTS "projects_docs_attestations" CASCADE;
DROP TABLE IF EXISTS "projects_docs_waivers" CASCADE;
DELETE FROM "projects_work_item_types" WHERE "key" = 'goal';
