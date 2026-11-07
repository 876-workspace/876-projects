CREATE TABLE "projects_docs_requirement_resolutions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "requirement_id" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "tier" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "execution_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_requirement_resolutions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "projects_docs_requirement_resolutions_tenant_id_run_id_requirement_id_key" ON "projects_docs_requirement_resolutions"("tenant_id", "run_id", "requirement_id");
CREATE INDEX "projects_docs_requirement_resolutions_tenant_id_project_id_idx" ON "projects_docs_requirement_resolutions"("tenant_id", "project_id");
