BEGIN;

CREATE TABLE "projects_issue_claims" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "execution_id" TEXT NOT NULL,
    "parent_execution_id" TEXT,
    "harness_key" TEXT,
    "account_label" TEXT,
    "machine_id" TEXT,
    "scope_paths" TEXT[],
    "repository" TEXT,
    "branch" TEXT,
    "previous_status" TEXT,
    "previous_state_id" TEXT,
    "started_status" TEXT,
    "joined" BOOLEAN NOT NULL DEFAULT false,
    "started_at" BIGINT NOT NULL,
    "last_heartbeat_at" BIGINT NOT NULL,
    "released_at" BIGINT,
    "release_reason" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_issue_claims_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "projects_issue_claims_tenant_id_issue_id_released_at_idx"
    ON "projects_issue_claims"("tenant_id", "issue_id", "released_at");
CREATE INDEX "projects_issue_claims_tenant_id_project_id_released_at_idx"
    ON "projects_issue_claims"("tenant_id", "project_id", "released_at");
CREATE INDEX "projects_issue_claims_tenant_id_execution_id_released_at_idx"
    ON "projects_issue_claims"("tenant_id", "execution_id", "released_at");

ALTER TABLE "projects_issue_claims"
    ADD CONSTRAINT "projects_issue_claims_tenant_id_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_issue_claims"
    ADD CONSTRAINT "projects_issue_claims_tenant_id_issue_id_fkey"
    FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_issue_claims"
    ADD CONSTRAINT "projects_issue_claims_tenant_id_execution_id_fkey"
    FOREIGN KEY ("tenant_id", "execution_id") REFERENCES "projects_executions"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
