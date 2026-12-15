-- Every "blocks" relation becomes a finish-to-start dependency: the source
-- Issue is the predecessor, the target Issue the successor. Pairs that already
-- have a dependency keep it. createdBy and createdAt carry over. The relation
-- rows are removed in the same statement, so no Issue is blocked twice and the
-- blocked flag reads the same before and after.
WITH moved AS (
  DELETE FROM "projects_issue_relations"
  WHERE "type" = 'blocks'
  RETURNING "id", "tenant_id", "source_issue_id", "target_issue_id", "created_by", "created_at"
)
INSERT INTO "projects_issue_dependencies"
  ("id", "tenant_id", "predecessor_issue_id", "successor_issue_id", "type", "lag_minutes", "created_by", "created_at")
SELECT 'isd_' || md5(m."id"), m."tenant_id", m."source_issue_id", m."target_issue_id",
  'finish-to-start', 0, m."created_by", m."created_at"
FROM moved m
ON CONFLICT ("tenant_id", "predecessor_issue_id", "successor_issue_id") DO NOTHING;
