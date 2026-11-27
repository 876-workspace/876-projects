-- Phase 4 item 7: content_schema_version only copied content_json.version and no
-- code branches on it. API responses that show `contentSchemaVersion` now read it
-- from the stored document. `structure_version` on docs pages stays: docs
-- revisions use it for optimistic concurrency. No `policy_version` column exists.
-- 24 November dump: every row's value equals content_json.version (all NULL).

ALTER TABLE "projects_discussion_posts" DROP COLUMN "content_schema_version";
ALTER TABLE "projects_discussion_post_edits" DROP COLUMN "content_schema_version";
ALTER TABLE "projects_status_updates" DROP COLUMN "content_schema_version";
ALTER TABLE "projects_status_update_comments" DROP COLUMN "content_schema_version";
ALTER TABLE "projects_comments" DROP COLUMN "content_schema_version";
ALTER TABLE "projects_plan_revisions" DROP COLUMN "content_schema_version";
