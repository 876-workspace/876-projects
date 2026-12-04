UPDATE projects_runs AS r
SET created_by_user_id = i.creator_user_id
FROM projects_issues AS i
WHERE r.created_by_user_id IS NULL
  AND i.tenant_id = r.tenant_id
  AND i.id = r.issue_id
  AND i.creator_user_id IS NOT NULL;
