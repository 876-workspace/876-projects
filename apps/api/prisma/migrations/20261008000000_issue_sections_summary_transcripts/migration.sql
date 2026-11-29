-- Add structured issue content and transcript metadata without changing existing rows.
ALTER TABLE "projects_issues" ADD COLUMN "summary" TEXT;
ALTER TABLE "projects_implementation_runs" ADD COLUMN "summary" TEXT;
ALTER TABLE "projects_implementation_briefs" ADD COLUMN "author_execution_id" TEXT;
ALTER TABLE "projects_implementation_briefs" ADD COLUMN "author_user_id" TEXT;

CREATE INDEX "projects_implementation_briefs_tenant_id_author_execution_id_idx"
ON "projects_implementation_briefs"("tenant_id", "author_execution_id");

CREATE TABLE "projects_issue_sections" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body_markdown" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "origin" TEXT NOT NULL DEFAULT 'manual',
    "client_visible" BOOLEAN NOT NULL DEFAULT false,
    "author_user_id" TEXT,
    "author_execution_id" TEXT,
    "deleted_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_issue_sections_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "projects_issue_sections_tenant_id_issue_id_position_idx"
ON "projects_issue_sections"("tenant_id", "issue_id", "position");

ALTER TABLE "projects_issue_sections"
ADD CONSTRAINT "projects_issue_sections_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_issue_sections"
ADD CONSTRAINT "projects_issue_sections_issue_id_fkey"
FOREIGN KEY ("issue_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_issue_sections"
ADD CONSTRAINT "projects_issue_sections_author_execution_id_fkey"
FOREIGN KEY ("author_execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "projects_agent_transcripts" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "harness_session_id" TEXT,
    "execution_id" TEXT,
    "run_id" TEXT,
    "file_id" TEXT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'jsonl',
    "message_count" INTEGER NOT NULL DEFAULT 0,
    "byte_size" INTEGER NOT NULL DEFAULT 0,
    "capture_policy" TEXT NOT NULL,
    "redaction_status" TEXT NOT NULL DEFAULT 'pending',
    "started_at" BIGINT,
    "ended_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_agent_transcripts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "projects_agent_transcripts_tenant_id_run_id_idx"
ON "projects_agent_transcripts"("tenant_id", "run_id");
CREATE INDEX "projects_agent_transcripts_tenant_id_execution_id_idx"
ON "projects_agent_transcripts"("tenant_id", "execution_id");

ALTER TABLE "projects_agent_transcripts"
ADD CONSTRAINT "projects_agent_transcripts_tenant_id_fkey"
FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_agent_transcripts"
ADD CONSTRAINT "projects_agent_transcripts_harness_session_id_fkey"
FOREIGN KEY ("harness_session_id") REFERENCES "projects_harness_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_agent_transcripts"
ADD CONSTRAINT "projects_agent_transcripts_execution_id_fkey"
FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_agent_transcripts"
ADD CONSTRAINT "projects_agent_transcripts_run_id_fkey"
FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
