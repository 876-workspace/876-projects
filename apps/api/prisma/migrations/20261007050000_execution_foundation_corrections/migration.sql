-- Immutable plan snapshots and ordered retries; existing rows are retained.
ALTER TABLE projects_wiki_revisions ADD COLUMN plan_revision_number INTEGER;
ALTER TABLE projects_wiki_revisions ADD COLUMN plan_status TEXT;
ALTER TABLE projects_wiki_revisions ADD COLUMN plan_summary TEXT;
ALTER TABLE projects_wiki_revisions ADD COLUMN plan_source_ref TEXT;
WITH ranked AS (
  SELECT revision.id, ROW_NUMBER() OVER (PARTITION BY revision.page_id ORDER BY revision.created_at, revision.id)::INTEGER AS number
  FROM projects_wiki_revisions revision
  JOIN projects_wiki_pages page ON page.id = revision.page_id
  WHERE page.kind = 'implementation-plan'
)
UPDATE projects_wiki_revisions revision SET plan_revision_number = ranked.number
FROM ranked WHERE revision.id = ranked.id;

ALTER TABLE projects_implementation_task_attempts ADD COLUMN attempt_number INTEGER NOT NULL DEFAULT 1;
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY tenant_id, task_id, run_id ORDER BY created_at, id)::INTEGER AS number
  FROM projects_implementation_task_attempts
)
UPDATE projects_implementation_task_attempts attempt SET attempt_number = ranked.number
FROM ranked WHERE attempt.id = ranked.id;
CREATE UNIQUE INDEX projects_task_attempt_number_key ON projects_implementation_task_attempts(tenant_id, task_id, run_id, attempt_number);
