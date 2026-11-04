-- New tables: code_pull_requests (one provider PR state per repository and number,
-- referenced by N development links), its reviewer/check/preview children, and
-- projects_github_user_links (admin-managed GitHub to Projects user mapping).

-- AlterTable
ALTER TABLE "projects_github_workspace_installations"
  ADD COLUMN "state" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN "permissions" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "events" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "suspended_at" BIGINT,
  ADD COLUMN "removed_at" BIGINT;

-- AlterTable
ALTER TABLE "projects_github_repository_connections"
  ADD COLUMN "default_branch" TEXT,
  ADD COLUMN "is_private" BOOLEAN,
  ADD COLUMN "is_archived" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "enabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "removed_at" BIGINT;

-- CreateTable
CREATE TABLE "code_pull_requests" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT,
    "state" TEXT NOT NULL DEFAULT 'open',
    "draft" BOOLEAN NOT NULL DEFAULT false,
    "author_login" TEXT,
    "author_is_bot" BOOLEAN NOT NULL DEFAULT false,
    "base_branch" TEXT,
    "head_branch" TEXT,
    "head_sha" TEXT,
    "merge_commit_sha" TEXT,
    "additions" INTEGER,
    "deletions" INTEGER,
    "changed_files" INTEGER,
    "review_state" TEXT NOT NULL DEFAULT 'NONE',
    "checks_state" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "last_event_at" BIGINT NOT NULL,
    "opened_at" BIGINT,
    "closed_at" BIGINT,
    "merged_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "code_pull_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_pull_request_reviewers" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "pull_request_id" TEXT NOT NULL,
    "login" TEXT NOT NULL,
    "github_user_id" TEXT,
    "bot" BOOLEAN NOT NULL DEFAULT false,
    "state" TEXT NOT NULL,
    "review_id" TEXT,
    "state_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "code_pull_request_reviewers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_pull_request_checks" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "pull_request_id" TEXT NOT NULL,
    "head_sha" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "observed_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "code_pull_request_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_pull_request_previews" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "pull_request_id" TEXT NOT NULL,
    "head_sha" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "environment" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "last_activity_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "code_pull_request_previews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_github_user_links" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "github_user_id" TEXT NOT NULL,
    "github_login" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_github_user_links_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "work_item_development_links" ADD COLUMN "code_pull_request_id" TEXT;

-- CreateIndex
CREATE INDEX "code_pull_requests_tenant_id_repository_id_head_sha_idx" ON "code_pull_requests"("tenant_id", "repository_id", "head_sha");
CREATE UNIQUE INDEX "code_pull_requests_tenant_id_repository_id_number_key" ON "code_pull_requests"("tenant_id", "repository_id", "number");
CREATE INDEX "code_pull_request_reviewers_tenant_id_pull_request_id_idx" ON "code_pull_request_reviewers"("tenant_id", "pull_request_id");
CREATE UNIQUE INDEX "code_pull_request_reviewers_pull_request_id_login_key" ON "code_pull_request_reviewers"("pull_request_id", "login");
CREATE INDEX "code_pull_request_checks_pull_request_id_head_sha_idx" ON "code_pull_request_checks"("pull_request_id", "head_sha");
CREATE UNIQUE INDEX "code_pull_request_checks_pull_request_id_kind_external_id_key" ON "code_pull_request_checks"("pull_request_id", "kind", "external_id");
CREATE UNIQUE INDEX "code_pull_request_previews_pull_request_id_provider_environ_key" ON "code_pull_request_previews"("pull_request_id", "provider", "environment");
CREATE UNIQUE INDEX "projects_github_user_links_tenant_id_user_id_key" ON "projects_github_user_links"("tenant_id", "user_id");
CREATE UNIQUE INDEX "projects_github_user_links_tenant_id_github_user_id_key" ON "projects_github_user_links"("tenant_id", "github_user_id");
CREATE INDEX "work_item_development_links_code_pull_request_id_idx" ON "work_item_development_links"("code_pull_request_id");

-- AddForeignKey
ALTER TABLE "code_pull_requests" ADD CONSTRAINT "code_pull_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "code_pull_requests" ADD CONSTRAINT "code_pull_requests_repository_id_fkey" FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "code_pull_request_reviewers" ADD CONSTRAINT "code_pull_request_reviewers_pull_request_id_fkey" FOREIGN KEY ("pull_request_id") REFERENCES "code_pull_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "code_pull_request_checks" ADD CONSTRAINT "code_pull_request_checks_pull_request_id_fkey" FOREIGN KEY ("pull_request_id") REFERENCES "code_pull_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "code_pull_request_previews" ADD CONSTRAINT "code_pull_request_previews_pull_request_id_fkey" FOREIGN KEY ("pull_request_id") REFERENCES "code_pull_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_github_user_links" ADD CONSTRAINT "projects_github_user_links_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "work_item_development_links" ADD CONSTRAINT "work_item_development_links_code_pull_request_id_fkey" FOREIGN KEY ("code_pull_request_id") REFERENCES "code_pull_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;
