-- CreateTable
CREATE TABLE "projects_releases" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "start_date" BIGINT,
    "release_date" BIGINT,
    "released_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_releases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_github_team_new_claims" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "pull_request_number" INTEGER NOT NULL,
    "issue_id" TEXT,
    "claimed_at" BIGINT NOT NULL,

    CONSTRAINT "projects_github_team_new_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_github_team_new_claims_tenant_id_repository_id_pull_request_number_key" ON "projects_github_team_new_claims"("tenant_id", "repository_id", "pull_request_number");

-- CreateTable
CREATE TABLE "projects_github_smart_commit_executions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "commit_sha" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "command" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_github_smart_commit_executions_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "projects_issues" ADD COLUMN "release_id" TEXT;

-- AlterTable
ALTER TABLE "projects_github_project_configs" ADD COLUMN "smart_commits_enabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "projects_github_project_configs" ADD COLUMN "team_new_enabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "projects_releases_project_id_name_key" ON "projects_releases"("project_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "projects_releases_id_tenant_id_key" ON "projects_releases"("id", "tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_releases_tenant_id_id_key" ON "projects_releases"("tenant_id", "id");

-- CreateIndex
CREATE INDEX "projects_releases_tenant_id_project_id_idx" ON "projects_releases"("tenant_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_releases_id_tenant_id_project_id_key" ON "projects_releases"("id", "tenant_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_github_smart_commit_executions_tenant_id_commit_sha_issue_id_command_key" ON "projects_github_smart_commit_executions"("tenant_id", "commit_sha", "issue_id", "command");

-- CreateIndex
CREATE INDEX "projects_issues_tenant_id_release_id_idx" ON "projects_issues"("tenant_id", "release_id");

-- AddForeignKey
ALTER TABLE "projects_releases" ADD CONSTRAINT "projects_releases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_releases" ADD CONSTRAINT "projects_releases_project_id_tenant_id_fkey" FOREIGN KEY ("project_id", "tenant_id") REFERENCES "projects_projects"("id", "tenant_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- An Issue may only point at a Release of its own Project. The composite key
-- carries project_id; MATCH SIMPLE skips it when project_id is null, so the
-- CHECK makes a Release without a Project impossible.
ALTER TABLE "projects_issues" ADD CONSTRAINT "projects_issues_release_requires_project_check" CHECK ("release_id" IS NULL OR "project_id" IS NOT NULL);

-- AddForeignKey
-- SET NULL (release_id) clears only the Release; a plain SET NULL would also null tenant_id and project_id.
ALTER TABLE "projects_issues" ADD CONSTRAINT "projects_issues_release_id_tenant_id_project_id_fkey" FOREIGN KEY ("release_id", "tenant_id", "project_id") REFERENCES "projects_releases"("id", "tenant_id", "project_id") ON DELETE SET NULL ("release_id") ON UPDATE CASCADE;
