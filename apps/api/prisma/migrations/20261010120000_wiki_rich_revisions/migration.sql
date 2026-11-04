-- Rich revision snapshots: format-tagged bodies plus a current-revision
-- pointer for optimistic concurrency. Existing rows keep their exact bytes;
-- old snapshots read back as Markdown and are never converted.
ALTER TABLE projects_wiki_revisions ADD COLUMN content_format TEXT NOT NULL DEFAULT 'markdown';
ALTER TABLE projects_wiki_revisions ADD COLUMN content_json JSONB;
ALTER TABLE projects_wiki_revisions ADD COLUMN content_schema_version INTEGER;
ALTER TABLE projects_wiki_pages ADD COLUMN current_revision_id TEXT;
WITH latest AS (
  SELECT DISTINCT ON (revision.page_id) revision.page_id, revision.id
  FROM projects_wiki_revisions revision
  ORDER BY revision.page_id, revision.plan_revision_number DESC NULLS LAST, revision.created_at DESC, revision.id DESC
)
UPDATE projects_wiki_pages page SET current_revision_id = latest.id
FROM latest WHERE page.id = latest.page_id;
