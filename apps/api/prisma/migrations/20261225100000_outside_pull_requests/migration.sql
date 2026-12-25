-- AlterTable
ALTER TABLE "code_pull_requests" ADD COLUMN     "body_agent_evidence" TEXT,
ADD COLUMN     "body_agent_key" TEXT,
ADD COLUMN     "set_agent_key" TEXT,
ADD COLUMN     "set_at" BIGINT,
ADD COLUMN     "set_by_user_id" TEXT,
ADD COLUMN     "set_model" TEXT,
ADD COLUMN     "stated_issue_keys" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "projects_code_branch_agent_marks" (
    "tenant_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "branch" TEXT NOT NULL,
    "agent_key" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "marked_at" BIGINT NOT NULL,

    CONSTRAINT "projects_code_branch_agent_marks_pkey" PRIMARY KEY ("tenant_id","repository_id","branch")
);

-- CreateIndex
CREATE INDEX "code_pull_requests_tenant_id_state_latest_activity_at_idx" ON "code_pull_requests"("tenant_id", "state", "latest_activity_at");

-- AddForeignKey
ALTER TABLE "projects_code_branch_agent_marks" ADD CONSTRAINT "code_branch_agent_marks_repo_fkey" FOREIGN KEY ("tenant_id", "repository_id") REFERENCES "projects_repositories"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
