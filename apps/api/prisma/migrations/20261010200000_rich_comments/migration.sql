-- Rich comments: format-tagged bodies on live comments, discussion posts,
-- and post edit snapshots. Existing rows keep their exact bytes; old content
-- reads back as Markdown and is never converted.
ALTER TABLE projects_comments ADD COLUMN content_format TEXT NOT NULL DEFAULT 'markdown';
ALTER TABLE projects_comments ADD COLUMN content_json JSONB;
ALTER TABLE projects_comments ADD COLUMN content_schema_version INTEGER;
ALTER TABLE projects_discussion_posts ADD COLUMN content_format TEXT NOT NULL DEFAULT 'markdown';
ALTER TABLE projects_discussion_posts ADD COLUMN content_json JSONB;
ALTER TABLE projects_discussion_posts ADD COLUMN content_schema_version INTEGER;
ALTER TABLE projects_discussion_post_edits ADD COLUMN content_format TEXT NOT NULL DEFAULT 'markdown';
ALTER TABLE projects_discussion_post_edits ADD COLUMN content_json JSONB;
ALTER TABLE projects_discussion_post_edits ADD COLUMN content_schema_version INTEGER;
