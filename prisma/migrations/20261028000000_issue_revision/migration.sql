-- Optimistic concurrency for Issue updates. Existing rows start at revision 0.
ALTER TABLE projects_issues ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
