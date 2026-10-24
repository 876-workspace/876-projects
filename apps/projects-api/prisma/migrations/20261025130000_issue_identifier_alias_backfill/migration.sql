-- Ensure legacy and Team-owned canonical identifiers resolve through the same
-- alias-capable lookup table. The canonical Issue identifier remains unchanged.
INSERT INTO "projects_issue_identifier_aliases" (
  "id",
  "tenant_id",
  "issue_id",
  "identifier",
  "created_at"
)
SELECT
  'issueIdentifierAlias_' || issue."id",
  issue."tenant_id",
  issue."id",
  issue."identifier",
  issue."created_at"
FROM "projects_issues" AS issue
ON CONFLICT ("tenant_id", "identifier") DO NOTHING;
