-- 876 Projects delivery module: repositories, implementation runs, steps,
-- briefs, dependencies, decisions, agent executions, verification checks,
-- acceptance criteria, and tenant module state.

CREATE TABLE "projects_repositories" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "provider_key" TEXT,
    "default_branch" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_repositories_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projects_repositories_tenant_name_idx" ON "projects_repositories"("tenant_id", "name");
ALTER TABLE "projects_repositories" ADD CONSTRAINT "projects_repositories_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "projects_project_repositories" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "repository_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_project_repositories_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_project_repositories_project_repository_key" UNIQUE ("project_id", "repository_id")
);
CREATE INDEX "projects_project_repositories_tenant_project_idx" ON "projects_project_repositories"("tenant_id", "project_id");
ALTER TABLE "projects_project_repositories" ADD CONSTRAINT "projects_project_repositories_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_project_repositories" ADD CONSTRAINT "projects_project_repositories_project_fk"
    FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_project_repositories" ADD CONSTRAINT "projects_project_repositories_repository_fk"
    FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "projects_implementation_runs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "strategy" TEXT NOT NULL DEFAULT 'direct',
    "base_branch" TEXT,
    "working_branch" TEXT,
    "targets" TEXT[] NOT NULL,
    "started_at" BIGINT,
    "completed_at" BIGINT,
    "created_by_user_id" TEXT,
    "source_ref" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_implementation_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_implementation_runs_issue_number_key" UNIQUE ("issue_id", "number"),
    CONSTRAINT "projects_implementation_runs_tenant_source_ref_key" UNIQUE ("tenant_id", "source_ref")
);
CREATE INDEX "projects_implementation_runs_tenant_issue_idx" ON "projects_implementation_runs"("tenant_id", "issue_id");
CREATE INDEX "projects_implementation_runs_tenant_project_idx" ON "projects_implementation_runs"("tenant_id", "project_id");
ALTER TABLE "projects_implementation_runs" ADD CONSTRAINT "projects_implementation_runs_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_runs" ADD CONSTRAINT "projects_implementation_runs_issue_fk"
    FOREIGN KEY ("issue_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_runs" ADD CONSTRAINT "projects_implementation_runs_project_fk"
    FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "projects_implementation_steps" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description_markdown" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'planned',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_implementation_steps_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_implementation_steps_run_key_key" UNIQUE ("run_id", "key")
);
CREATE INDEX "projects_implementation_steps_tenant_run_idx" ON "projects_implementation_steps"("tenant_id", "run_id");
ALTER TABLE "projects_implementation_steps" ADD CONSTRAINT "projects_implementation_steps_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_steps" ADD CONSTRAINT "projects_implementation_steps_run_fk"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "projects_implementation_briefs" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "step_id" TEXT,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body_markdown" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scope_paths" TEXT[] NOT NULL,
    "forbidden_paths" TEXT[] NOT NULL,
    "recommended_capability" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_implementation_briefs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_implementation_briefs_run_key_key" UNIQUE ("run_id", "key")
);
CREATE INDEX "projects_implementation_briefs_tenant_run_idx" ON "projects_implementation_briefs"("tenant_id", "run_id");
ALTER TABLE "projects_implementation_briefs" ADD CONSTRAINT "projects_implementation_briefs_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_briefs" ADD CONSTRAINT "projects_implementation_briefs_run_fk"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_briefs" ADD CONSTRAINT "projects_implementation_briefs_step_fk"
    FOREIGN KEY ("step_id") REFERENCES "projects_implementation_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "projects_implementation_dependencies" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "from_type" TEXT NOT NULL,
    "from_id" TEXT NOT NULL,
    "to_type" TEXT NOT NULL,
    "to_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    CONSTRAINT "projects_implementation_dependencies_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_implementation_dependencies_run_edge_key" UNIQUE ("run_id", "from_type", "from_id", "to_type", "to_id")
);
CREATE INDEX "projects_implementation_dependencies_tenant_run_idx" ON "projects_implementation_dependencies"("tenant_id", "run_id");
ALTER TABLE "projects_implementation_dependencies" ADD CONSTRAINT "projects_implementation_dependencies_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_dependencies" ADD CONSTRAINT "projects_implementation_dependencies_run_fk"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "projects_implementation_decisions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "step_id" TEXT,
    "title" TEXT NOT NULL,
    "decision_markdown" TEXT NOT NULL,
    "rationale_markdown" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "superseded_by_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_implementation_decisions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projects_implementation_decisions_tenant_run_idx" ON "projects_implementation_decisions"("tenant_id", "run_id");
ALTER TABLE "projects_implementation_decisions" ADD CONSTRAINT "projects_implementation_decisions_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_decisions" ADD CONSTRAINT "projects_implementation_decisions_run_fk"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_decisions" ADD CONSTRAINT "projects_implementation_decisions_step_fk"
    FOREIGN KEY ("step_id") REFERENCES "projects_implementation_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_implementation_decisions" ADD CONSTRAINT "projects_implementation_decisions_supersede_fk"
    FOREIGN KEY ("superseded_by_id") REFERENCES "projects_implementation_decisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "projects_agent_executions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "step_id" TEXT,
    "brief_id" TEXT,
    "parent_execution_id" TEXT,
    "role" TEXT NOT NULL,
    "harness_key" TEXT,
    "harness_version" TEXT,
    "model_key" TEXT,
    "raw_model_identifier" TEXT,
    "reasoning_effort" TEXT,
    "raw_reasoning_effort" TEXT,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "started_at" BIGINT,
    "finished_at" BIGINT,
    "exit_code" INTEGER,
    "termination_reason" TEXT,
    "report_markdown" TEXT,
    "report_summary" TEXT,
    "report_outcome" TEXT,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_agent_executions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projects_agent_executions_tenant_run_idx" ON "projects_agent_executions"("tenant_id", "run_id");
CREATE INDEX "projects_agent_executions_tenant_brief_idx" ON "projects_agent_executions"("tenant_id", "brief_id");
ALTER TABLE "projects_agent_executions" ADD CONSTRAINT "projects_agent_executions_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_agent_executions" ADD CONSTRAINT "projects_agent_executions_run_fk"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_agent_executions" ADD CONSTRAINT "projects_agent_executions_step_fk"
    FOREIGN KEY ("step_id") REFERENCES "projects_implementation_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_agent_executions" ADD CONSTRAINT "projects_agent_executions_brief_fk"
    FOREIGN KEY ("brief_id") REFERENCES "projects_implementation_briefs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_agent_executions" ADD CONSTRAINT "projects_agent_executions_parent_fk"
    FOREIGN KEY ("parent_execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "projects_verification_checks" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "step_id" TEXT,
    "brief_id" TEXT,
    "execution_id" TEXT,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "level" TEXT NOT NULL DEFAULT 'worker',
    "command" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "summary" TEXT NOT NULL DEFAULT '',
    "test_count" INTEGER,
    "failure_count" INTEGER,
    "duration_ms" INTEGER,
    "external_url" TEXT,
    "verified_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_verification_checks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projects_verification_checks_tenant_run_idx" ON "projects_verification_checks"("tenant_id", "run_id");
ALTER TABLE "projects_verification_checks" ADD CONSTRAINT "projects_verification_checks_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_verification_checks" ADD CONSTRAINT "projects_verification_checks_run_fk"
    FOREIGN KEY ("run_id") REFERENCES "projects_implementation_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_verification_checks" ADD CONSTRAINT "projects_verification_checks_step_fk"
    FOREIGN KEY ("step_id") REFERENCES "projects_implementation_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_verification_checks" ADD CONSTRAINT "projects_verification_checks_brief_fk"
    FOREIGN KEY ("brief_id") REFERENCES "projects_implementation_briefs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "projects_verification_checks" ADD CONSTRAINT "projects_verification_checks_execution_fk"
    FOREIGN KEY ("execution_id") REFERENCES "projects_agent_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "projects_acceptance_criteria" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "verified_at" BIGINT,
    "verified_by_user_id" TEXT,
    "verified_by_execution_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_acceptance_criteria_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "projects_acceptance_criteria_tenant_issue_idx" ON "projects_acceptance_criteria"("tenant_id", "issue_id");
ALTER TABLE "projects_acceptance_criteria" ADD CONSTRAINT "projects_acceptance_criteria_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_acceptance_criteria" ADD CONSTRAINT "projects_acceptance_criteria_issue_fk"
    FOREIGN KEY ("issue_id") REFERENCES "projects_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "projects_organization_modules" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,
    CONSTRAINT "projects_organization_modules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "projects_organization_modules_tenant_module_key" UNIQUE ("tenant_id", "module")
);
CREATE INDEX "projects_organization_modules_tenant_idx" ON "projects_organization_modules"("tenant_id");
ALTER TABLE "projects_organization_modules" ADD CONSTRAINT "projects_organization_modules_tenant_fk"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_wiki_pages" ADD COLUMN "issue_id" TEXT;
ALTER TABLE "projects_wiki_pages" ADD COLUMN "implementation_run_id" TEXT;
ALTER TABLE "projects_wiki_pages" ADD COLUMN "kind" TEXT;

ALTER TABLE "work_item_development_links" ADD COLUMN "implementation_run_id" TEXT;
ALTER TABLE "work_item_development_links" ADD COLUMN "repository_id" TEXT;
ALTER TABLE "work_item_development_links" ADD COLUMN "metadata" JSONB;
ALTER TABLE "work_item_development_links" ADD CONSTRAINT "work_item_development_links_repository_fk"
    FOREIGN KEY ("repository_id") REFERENCES "projects_repositories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
