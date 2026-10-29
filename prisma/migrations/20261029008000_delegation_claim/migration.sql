CREATE TABLE "projects_delegation_claims" (
  "token_hash" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "execution_id" TEXT NOT NULL,
  "created_by_execution_id" TEXT NOT NULL,
  "expires_at" BIGINT NOT NULL,
  "consumed_at" BIGINT,
  CONSTRAINT "projects_delegation_claims_pkey" PRIMARY KEY ("token_hash"),
  CONSTRAINT "projects_delegation_claims_execution_id_fkey" FOREIGN KEY ("execution_id") REFERENCES "projects_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "projects_delegation_claims_tenant_id_execution_id_idx" ON "projects_delegation_claims"("tenant_id", "execution_id");
