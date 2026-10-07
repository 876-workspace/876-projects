-- Phase 2: issue plans, durable implementation tasks, run attempts, and
-- harness-native sync identity. Existing Delivery rows remain readable.

ALTER TABLE "projects_implementation_steps" ADD COLUMN "kind" TEXT;
ALTER TABLE "projects_implementation_steps" ADD COLUMN "goal_markdown" TEXT;
ALTER TABLE "projects_implementation_steps" ADD COLUMN "completion_criteria" JSONB;
ALTER TABLE "projects_implementation_steps" ADD COLUMN "source_ref" TEXT;
ALTER TABLE "projects_implementation_steps" ADD COLUMN "started_at" BIGINT;
ALTER TABLE "projects_implementation_steps" ADD COLUMN "finished_at" BIGINT;
CREATE UNIQUE INDEX "projects_implementation_steps_tenant_id_source_ref_key"
  ON "projects_implementation_steps"("tenant_id", "source_ref");

ALTER TABLE "projects_wiki_pages" ADD COLUMN "implementation_plan_status" TEXT;
ALTER TABLE "projects_wiki_pages" ADD COLUMN "implementation_plan_source_ref" TEXT;
ALTER TABLE "projects_wiki_pages" ADD COLUMN "implementation_plan_summary" TEXT;
ALTER TABLE "projects_wiki_revisions" ADD COLUMN "author_execution_id" TEXT;
ALTER TABLE "projects_implementation_runs" ADD COLUMN "plan_page_id" TEXT;
ALTER TABLE "projects_implementation_runs" ADD COLUMN "plan_revision_id" TEXT;

-- Preserve run-linked plans while making the issue the durable plan owner.
UPDATE "projects_wiki_pages" AS page
SET "issue_id" = run."issue_id"
FROM "projects_implementation_runs" AS run
WHERE page."implementation_run_id" = run."id"
  AND page."kind" = 'implementation-plan'
  AND page."issue_id" IS NULL;

WITH ranked_pages AS (
  SELECT page."id", page."tenant_id", page."issue_id",
    ROW_NUMBER() OVER (
      PARTITION BY page."tenant_id", page."issue_id"
      ORDER BY page."updated_at" DESC, page."id" DESC
    ) AS position
  FROM "projects_wiki_pages" AS page
  WHERE page."kind" = 'implementation-plan'
    AND page."issue_id" IS NOT NULL
    AND page."deleted_at" IS NULL
)
UPDATE "projects_wiki_pages" AS page
SET "implementation_plan_status" = CASE WHEN ranked.position = 1 THEN 'active' ELSE 'superseded' END
FROM ranked_pages AS ranked
WHERE page."id" = ranked."id";

WITH run_plans AS (
  SELECT page."implementation_run_id" AS run_id, page."id" AS page_id,
    revision.id AS revision_id,
    ROW_NUMBER() OVER (
      PARTITION BY page."implementation_run_id"
      ORDER BY page."updated_at" DESC, revision."created_at" DESC NULLS LAST, revision.id DESC NULLS LAST
    ) AS position
  FROM "projects_wiki_pages" AS page
  LEFT JOIN LATERAL (
    SELECT revision.id, revision.created_at
    FROM "projects_wiki_revisions" AS revision
    WHERE revision."page_id" = page.id
    ORDER BY revision."created_at" DESC, revision.id DESC
    LIMIT 1
  ) AS revision ON TRUE
  WHERE page."kind" = 'implementation-plan'
    AND page."implementation_run_id" IS NOT NULL
    AND page."deleted_at" IS NULL
)
UPDATE "projects_implementation_runs" AS run
SET "plan_page_id" = plan.page_id, "plan_revision_id" = plan.revision_id
FROM run_plans AS plan
WHERE run.id = plan.run_id AND plan.position = 1;

CREATE UNIQUE INDEX "projects_wiki_pages_one_active_issue_plan_key"
  ON "projects_wiki_pages"("tenant_id", "issue_id")
  WHERE "kind" = 'implementation-plan'
    AND "implementation_plan_status" = 'active'
    AND "deleted_at" IS NULL;
CREATE INDEX "projects_wiki_pages_issue_plan_idx"
  ON "projects_wiki_pages"("tenant_id", "issue_id", "kind", "implementation_plan_status");
CREATE INDEX "projects_implementation_runs_plan_revision_idx"
  ON "projects_implementation_runs"("tenant_id", "plan_page_id", "plan_revision_id");

CREATE TABLE "projects_implementation_tasks" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "issue_id" TEXT NOT NULL,
  "plan_page_id" TEXT,
  "phase_key" TEXT,
  "parent_task_id" TEXT,
  "key" TEXT,
  "title" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "status" TEXT NOT NULL DEFAULT 'pending',
  "position" INTEGER NOT NULL DEFAULT 0,
  "priority" TEXT NOT NULL DEFAULT 'none',
  "origin" TEXT NOT NULL DEFAULT 'projects',
  "source_ref" TEXT,
  "created_by_user_id" TEXT,
  "created_by_execution_id" TEXT,
  "assigned_execution_id" TEXT,
  "blocking_reason" TEXT,
  "started_at" BIGINT,
  "completed_at" BIGINT,
  "canceled_at" BIGINT,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_implementation_tasks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_implementation_tasks_tenant_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_tasks_project_fkey"
    FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_tasks_issue_fkey"
    FOREIGN KEY ("issue_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_tasks_parent_fkey"
    FOREIGN KEY ("parent_task_id") REFERENCES "projects_implementation_tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_implementation_tasks_tenant_issue_key_key"
  ON "projects_implementation_tasks"("tenant_id", "issue_id", "key");
CREATE UNIQUE INDEX "projects_implementation_tasks_tenant_source_ref_key"
  ON "projects_implementation_tasks"("tenant_id", "source_ref");
CREATE INDEX "projects_implementation_tasks_issue_status_position_idx"
  ON "projects_implementation_tasks"("tenant_id", "project_id", "issue_id", "status", "position");
CREATE INDEX "projects_implementation_tasks_assigned_execution_idx"
  ON "projects_implementation_tasks"("tenant_id", "assigned_execution_id");

CREATE TABLE "projects_implementation_task_attempts" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "task_id" TEXT NOT NULL,
  "run_id" TEXT NOT NULL,
  "execution_id" TEXT,
  "source_ref" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "started_at" BIGINT,
  "completed_at" BIGINT,
  "failure_reason" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_implementation_task_attempts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_implementation_task_attempts_tenant_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_task_attempts_task_fkey"
    FOREIGN KEY ("task_id") REFERENCES "projects_implementation_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_task_attempts_run_fkey"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_task_attempts_execution_fkey"
    FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_implementation_task_attempts_tenant_source_ref_key"
  ON "projects_implementation_task_attempts"("tenant_id", "source_ref");
CREATE INDEX "projects_implementation_task_attempts_run_status_idx"
  ON "projects_implementation_task_attempts"("tenant_id", "run_id", "status");
CREATE INDEX "projects_implementation_task_attempts_task_created_idx"
  ON "projects_implementation_task_attempts"("tenant_id", "task_id", "created_at");
CREATE INDEX "projects_implementation_task_attempts_execution_idx"
  ON "projects_implementation_task_attempts"("tenant_id", "execution_id");

CREATE TABLE "projects_implementation_task_sync_links" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "task_id" TEXT NOT NULL,
  "harness_session_id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "external_list_id" TEXT NOT NULL DEFAULT '',
  "external_task_id" TEXT NOT NULL,
  "last_external_revision" INTEGER,
  "last_synced_at" BIGINT NOT NULL,
  "metadata" JSONB,
  CONSTRAINT "projects_implementation_task_sync_links_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_implementation_task_sync_links_tenant_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_task_sync_links_task_fkey"
    FOREIGN KEY ("task_id") REFERENCES "projects_implementation_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_task_sync_links_session_fkey"
    FOREIGN KEY ("harness_session_id") REFERENCES "projects_harness_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_task_sync_session_provider_list_external_key"
  ON "projects_implementation_task_sync_links"("harness_session_id", "provider", "external_list_id", "external_task_id");
CREATE INDEX "projects_implementation_task_sync_links_task_idx"
  ON "projects_implementation_task_sync_links"("tenant_id", "task_id");
CREATE INDEX "projects_implementation_task_sync_links_session_revision_idx"
  ON "projects_implementation_task_sync_links"("tenant_id", "harness_session_id", "external_list_id", "last_external_revision");

CREATE TABLE "projects_implementation_task_sync_states" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "harness_session_id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "external_list_id" TEXT NOT NULL DEFAULT '',
  "run_id" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 0,
  "snapshot_hash" TEXT NOT NULL,
  "last_synced_at" BIGINT NOT NULL,
  CONSTRAINT "projects_implementation_task_sync_states_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_implementation_task_sync_states_tenant_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_task_sync_states_session_fkey"
    FOREIGN KEY ("harness_session_id") REFERENCES "projects_harness_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "projects_implementation_task_sync_states_run_fkey"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "projects_implementation_task_sync_states_session_provider_list_key"
  ON "projects_implementation_task_sync_states"("harness_session_id", "provider", "external_list_id");
CREATE INDEX "projects_implementation_task_sync_states_run_activity_idx"
  ON "projects_implementation_task_sync_states"("tenant_id", "run_id", "last_synced_at");
