ALTER TABLE projects_discussions ALTER COLUMN title DROP NOT NULL;
ALTER TABLE projects_discussions ADD COLUMN request_key TEXT, ADD COLUMN actor JSONB;
ALTER TABLE projects_discussion_posts ADD COLUMN request_key TEXT, ADD COLUMN actor JSONB;
CREATE UNIQUE INDEX projects_discussions_request_key_key ON projects_discussions(request_key);
CREATE UNIQUE INDEX projects_discussion_posts_request_key_key ON projects_discussion_posts(request_key);
CREATE INDEX projects_discussions_feed_idx ON projects_discussions(tenant_id, project_id, pinned DESC, created_at DESC, id DESC);
CREATE INDEX projects_discussion_posts_cursor_idx ON projects_discussion_posts(discussion_id, created_at, id);
