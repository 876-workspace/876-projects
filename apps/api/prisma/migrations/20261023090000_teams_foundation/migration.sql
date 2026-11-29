-- Expansion only: no identity conversion, counter cutover, or historical backfill.
-- AlterTable
ALTER TABLE "projects_issues" ADD COLUMN     "assignee_membership_id" TEXT,
ADD COLUMN     "team_id" TEXT;

-- AlterTable
ALTER TABLE "projects_projects" ADD COLUMN     "lead_membership_id" TEXT;

-- CreateTable
CREATE TABLE "projects_teams" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "color" TEXT,
    "parent_team_id" TEXT,
    "access_mode" TEXT NOT NULL DEFAULT 'open',
    "non_member_access" TEXT NOT NULL DEFAULT 'contribute',
    "allow_guests" BOOLEAN NOT NULL DEFAULT false,
    "invite_policy" TEXT NOT NULL DEFAULT 'owners',
    "share_policy" TEXT NOT NULL DEFAULT 'owners',
    "visibility_under_private_parent" TEXT,
    "timezone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "next_issue_number" INTEGER NOT NULL DEFAULT 1,
    "created_by_membership_id" TEXT,
    "retired_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_team_memberships" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "membership_id" TEXT NOT NULL,
    "effective_role" TEXT NOT NULL DEFAULT 'member',
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_team_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_team_membership_sources" (
    "id" TEXT NOT NULL,
    "team_membership_id" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL DEFAULT '',
    "granted_role" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_team_membership_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_project_teams" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'contributor',
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_project_teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_project_collaborators" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "membership_id" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'editor',
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_project_collaborators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_issue_identifier_aliases" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "issue_id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_issue_identifier_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_team_audit_events" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "team_id" TEXT NOT NULL,
    "actor_membership_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_team_audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_teams_tenant_id_status_idx" ON "projects_teams"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "projects_teams_tenant_id_parent_team_id_idx" ON "projects_teams"("tenant_id", "parent_team_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_teams_tenant_id_id_key" ON "projects_teams"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_teams_tenant_id_key_key" ON "projects_teams"("tenant_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "projects_teams_tenant_id_slug_key" ON "projects_teams"("tenant_id", "slug");

-- CreateIndex
CREATE INDEX "projects_team_memberships_tenant_id_membership_id_idx" ON "projects_team_memberships"("tenant_id", "membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_team_memberships_team_id_membership_id_key" ON "projects_team_memberships"("team_id", "membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_team_membership_sources_team_membership_id_source__key" ON "projects_team_membership_sources"("team_membership_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "projects_project_teams_tenant_id_team_id_idx" ON "projects_project_teams"("tenant_id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_project_teams_project_id_team_id_key" ON "projects_project_teams"("project_id", "team_id");

-- CreateIndex
CREATE INDEX "projects_project_collaborators_tenant_id_membership_id_idx" ON "projects_project_collaborators"("tenant_id", "membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_project_collaborators_project_id_membership_id_key" ON "projects_project_collaborators"("project_id", "membership_id");

-- CreateIndex
CREATE INDEX "projects_issue_identifier_aliases_issue_id_idx" ON "projects_issue_identifier_aliases"("issue_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_issue_identifier_aliases_tenant_id_identifier_key" ON "projects_issue_identifier_aliases"("tenant_id", "identifier");

-- CreateIndex
CREATE INDEX "projects_team_audit_events_tenant_id_team_id_created_at_idx" ON "projects_team_audit_events"("tenant_id", "team_id", "created_at");

-- CreateIndex
CREATE INDEX "projects_issues_tenant_id_team_id_status_idx" ON "projects_issues"("tenant_id", "team_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "projects_issues_tenant_id_id_key" ON "projects_issues"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_projects_tenant_id_id_key" ON "projects_projects"("tenant_id", "id");

-- AddForeignKey
ALTER TABLE "projects_issues" ADD CONSTRAINT "projects_issues_tenant_id_team_id_fkey" FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_teams" ADD CONSTRAINT "projects_teams_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_teams" ADD CONSTRAINT "projects_teams_tenant_id_parent_team_id_fkey" FOREIGN KEY ("tenant_id", "parent_team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_team_memberships" ADD CONSTRAINT "projects_team_memberships_tenant_id_team_id_fkey" FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_team_membership_sources" ADD CONSTRAINT "projects_team_membership_sources_team_membership_id_fkey" FOREIGN KEY ("team_membership_id") REFERENCES "projects_team_memberships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_teams" ADD CONSTRAINT "projects_project_teams_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_teams" ADD CONSTRAINT "projects_project_teams_tenant_id_team_id_fkey" FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_collaborators" ADD CONSTRAINT "projects_project_collaborators_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_issue_identifier_aliases" ADD CONSTRAINT "projects_issue_identifier_aliases_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_team_audit_events" ADD CONSTRAINT "projects_team_audit_events_tenant_id_team_id_fkey" FOREIGN KEY ("tenant_id", "team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- SQL-only invariants, intentionally stronger than free-form Prisma strings.
ALTER TABLE projects_teams
  ADD CONSTRAINT projects_teams_access_mode_check CHECK (access_mode IN ('open', 'closed', 'private')),
  ADD CONSTRAINT projects_teams_non_member_access_check CHECK (non_member_access IN ('none', 'view', 'comment', 'contribute')),
  ADD CONSTRAINT projects_teams_status_check CHECK (status IN ('active', 'retired')),
  ADD CONSTRAINT projects_teams_counter_check CHECK (next_issue_number > 0),
  ADD CONSTRAINT projects_teams_no_self_parent_check CHECK (parent_team_id IS NULL OR parent_team_id <> id),
  ADD CONSTRAINT projects_teams_policy_check CHECK (share_policy IN ('owners', 'members') AND invite_policy IN ('owners', 'members'));
ALTER TABLE projects_team_memberships
  ADD CONSTRAINT projects_team_memberships_role_check CHECK (effective_role IN ('owner', 'member')),
  ADD CONSTRAINT projects_team_memberships_status_check CHECK (status IN ('active', 'inactive'));
ALTER TABLE projects_team_membership_sources
  ADD CONSTRAINT projects_team_sources_type_check CHECK (source_type IN ('direct', 'org_group', 'org_default', 'migration', 'child_team_requirement', 'system')),
  ADD CONSTRAINT projects_team_sources_role_check CHECK (granted_role IN ('owner', 'member')),
  ADD CONSTRAINT projects_team_sources_group_never_owner CHECK (source_type <> 'org_group' OR granted_role = 'member');
ALTER TABLE projects_project_teams ADD CONSTRAINT projects_project_teams_role_check CHECK (role IN ('lead', 'contributor'));
ALTER TABLE projects_project_collaborators ADD CONSTRAINT projects_project_collaborators_role_check CHECK (role IN ('lead', 'editor', 'viewer'));
-- The bridge permits zero lead Teams until audited backfill, but never two.
CREATE UNIQUE INDEX projects_project_teams_one_lead ON projects_project_teams(project_id) WHERE role = 'lead';
