-- Directed duplicate relations point from the duplicate to the canonical issue.
-- Existing rows were normalized by id and stay readable as undirected duplicates.
ALTER TABLE projects_issue_relations ADD COLUMN directed BOOLEAN NOT NULL DEFAULT false;
