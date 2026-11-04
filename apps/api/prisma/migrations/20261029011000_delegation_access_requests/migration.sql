ALTER TABLE "projects_delegation_tokens" ADD COLUMN "read_issue_ids" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "projects_delegation_tokens" ADD COLUMN "extra_issue_grants" JSONB NOT NULL DEFAULT '[]'::jsonb;
CREATE TABLE "projects_delegation_access_requests" (
  "id" TEXT PRIMARY KEY,
  "tenant_id" TEXT NOT NULL,
  "execution_id" TEXT NOT NULL,
  "parent_execution_id" TEXT NOT NULL,
  "token_id" TEXT NOT NULL,
  "issue_id" TEXT NOT NULL,
  "capability" TEXT NOT NULL,
  "access" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "decision_reason" TEXT,
  "created_at" BIGINT NOT NULL,
  "decided_at" BIGINT
);
CREATE INDEX "projects_access_requests_execution_idx" ON "projects_delegation_access_requests" ("tenant_id", "execution_id", "status");
CREATE INDEX "projects_access_requests_parent_idx" ON "projects_delegation_access_requests" ("tenant_id", "parent_execution_id", "status");
