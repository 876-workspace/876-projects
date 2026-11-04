-- Teamspaces organize Docs navigation only. DocsPage access remains governed
-- by the owning Project and Team authorization resolvers.
ALTER TABLE "projects_docs_pages"
ADD CONSTRAINT "projects_docs_pages_tenant_id_id_key" UNIQUE ("tenant_id", "id");

CREATE TABLE "projects_docs_teamspaces" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "icon" TEXT,
  "access_mode" TEXT NOT NULL DEFAULT 'open',
  "allow_guests" BOOLEAN NOT NULL DEFAULT false,
  "status" TEXT NOT NULL DEFAULT 'active',
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "created_by_membership_id" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  "archived_at" BIGINT,
  CONSTRAINT "projects_docs_teamspaces_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_docs_teamspaces_tenant_fkey"
    FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE,
  CONSTRAINT "projects_docs_teamspaces_access_mode_check"
    CHECK ("access_mode" IN ('open', 'closed', 'private')),
  CONSTRAINT "projects_docs_teamspaces_status_check"
    CHECK ("status" IN ('active', 'archived')),
  CONSTRAINT "projects_docs_teamspaces_tenant_id_id_key"
    UNIQUE ("tenant_id", "id"),
  CONSTRAINT "projects_docs_teamspaces_tenant_id_slug_key"
    UNIQUE ("tenant_id", "slug")
);
CREATE INDEX "projects_docs_teamspaces_tenant_status_name_idx"
ON "projects_docs_teamspaces"("tenant_id", "status", "name");
CREATE UNIQUE INDEX "projects_docs_teamspaces_one_default_per_tenant_idx"
ON "projects_docs_teamspaces"("tenant_id") WHERE "is_default" = true;

CREATE TABLE "projects_docs_teamspace_memberships" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "teamspace_id" TEXT NOT NULL,
  "membership_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_docs_teamspace_memberships_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_docs_teamspace_memberships_teamspace_fkey"
    FOREIGN KEY ("tenant_id", "teamspace_id")
    REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE,
  CONSTRAINT "projects_docs_teamspace_memberships_status_check"
    CHECK ("status" IN ('active', 'inactive')),
  CONSTRAINT "projects_docs_teamspace_memberships_teamspace_id_membership_id_key"
    UNIQUE ("teamspace_id", "membership_id")
);
CREATE INDEX "projects_docs_teamspace_memberships_tenant_membership_status_idx"
ON "projects_docs_teamspace_memberships"("tenant_id", "membership_id", "status");

CREATE TABLE "projects_docs_teamspace_membership_sources" (
  "id" TEXT NOT NULL,
  "teamspace_membership_id" TEXT NOT NULL,
  "source_type" TEXT NOT NULL,
  "source_id" TEXT NOT NULL DEFAULT '',
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_docs_teamspace_membership_sources_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_docs_teamspace_membership_sources_membership_fkey"
    FOREIGN KEY ("teamspace_membership_id")
    REFERENCES "projects_docs_teamspace_memberships"("id") ON DELETE CASCADE,
  CONSTRAINT "projects_docs_teamspace_membership_sources_type_check"
    CHECK ("source_type" IN ('direct', 'org_group', 'org_default', 'team_link', 'migration', 'system')),
  CONSTRAINT "projects_docs_teamspace_membership_sources_membership_source_key"
    UNIQUE ("teamspace_membership_id", "source_type", "source_id")
);
CREATE INDEX "projects_docs_teamspace_membership_sources_source_idx"
ON "projects_docs_teamspace_membership_sources"("source_type", "source_id");

CREATE TABLE "projects_docs_teamspace_group_bindings" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "teamspace_id" TEXT NOT NULL,
  "org_group_id" TEXT NOT NULL,
  "sync_mode" TEXT NOT NULL DEFAULT 'additive',
  "status" TEXT NOT NULL DEFAULT 'active',
  "last_synced_at" BIGINT,
  "last_sync_status" TEXT,
  "last_sync_error" TEXT,
  "created_at" BIGINT NOT NULL,
  "updated_at" BIGINT NOT NULL,
  CONSTRAINT "projects_docs_teamspace_group_bindings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_docs_teamspace_group_bindings_teamspace_fkey"
    FOREIGN KEY ("tenant_id", "teamspace_id")
    REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE,
  CONSTRAINT "projects_docs_teamspace_group_bindings_sync_check"
    CHECK ("sync_mode" = 'additive'),
  CONSTRAINT "projects_docs_teamspace_group_bindings_status_check"
    CHECK ("status" IN ('active', 'removed')),
  CONSTRAINT "projects_docs_teamspace_group_bindings_scope_key"
    UNIQUE ("tenant_id", "teamspace_id", "org_group_id")
);
CREATE INDEX "projects_docs_teamspace_group_bindings_group_status_idx"
ON "projects_docs_teamspace_group_bindings"("tenant_id", "org_group_id", "status");

CREATE TABLE "projects_docs_teamspace_team_bindings" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "teamspace_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_docs_teamspace_team_bindings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_docs_teamspace_team_bindings_teamspace_fkey"
    FOREIGN KEY ("tenant_id", "teamspace_id")
    REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE,
  CONSTRAINT "projects_docs_teamspace_team_bindings_team_fkey"
    FOREIGN KEY ("tenant_id", "team_id")
    REFERENCES "projects_teams"("tenant_id", "id") ON DELETE CASCADE,
  CONSTRAINT "projects_docs_teamspace_team_bindings_status_check"
    CHECK ("status" IN ('active', 'removed')),
  CONSTRAINT "projects_docs_teamspace_team_bindings_scope_key"
    UNIQUE ("teamspace_id", "team_id")
);
CREATE INDEX "projects_docs_teamspace_team_bindings_team_status_idx"
ON "projects_docs_teamspace_team_bindings"("tenant_id", "team_id", "status");

CREATE TABLE "projects_docs_page_teamspaces" (
  "tenant_id" TEXT NOT NULL,
  "page_id" TEXT NOT NULL,
  "teamspace_id" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "projects_docs_page_teamspaces_pkey"
    PRIMARY KEY ("page_id", "teamspace_id"),
  CONSTRAINT "projects_docs_page_teamspaces_page_fkey"
    FOREIGN KEY ("tenant_id", "page_id")
    REFERENCES "projects_docs_pages"("tenant_id", "id") ON DELETE CASCADE,
  CONSTRAINT "projects_docs_page_teamspaces_teamspace_fkey"
    FOREIGN KEY ("tenant_id", "teamspace_id")
    REFERENCES "projects_docs_teamspaces"("tenant_id", "id") ON DELETE CASCADE
);
CREATE INDEX "projects_docs_page_teamspaces_navigation_idx"
ON "projects_docs_page_teamspaces"("tenant_id", "teamspace_id", "page_id");
