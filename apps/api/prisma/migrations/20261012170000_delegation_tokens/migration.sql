-- Delegated worker credentials: opaque short-lived tokens binding a worker
-- execution to its run/project/issue scope. Only the token hash is stored;
-- the raw token is returned once at issuance and never persisted.
CREATE TABLE "projects_delegation_tokens" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "execution_id" TEXT NOT NULL,
  "run_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "issue_ids" JSONB NOT NULL,
  "capabilities" JSONB,
  "token_hash" TEXT NOT NULL,
  "created_by_execution_id" TEXT,
  "expires_at" BIGINT NOT NULL,
  "revoked_at" BIGINT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_delegation_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "projects_delegation_tokens_tenant_id_token_hash_key" ON "projects_delegation_tokens"("tenant_id", "token_hash");
CREATE INDEX "projects_delegation_tokens_tenant_id_execution_id_idx" ON "projects_delegation_tokens"("tenant_id", "execution_id");
ALTER TABLE "projects_delegation_tokens" ADD CONSTRAINT "projects_delegation_tokens_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_delegation_tokens" ADD CONSTRAINT "projects_delegation_tokens_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
