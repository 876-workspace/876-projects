-- CreateTable
CREATE TABLE "projects_initiatives" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "summary" TEXT,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'proposed',
    "health" TEXT NOT NULL DEFAULT 'no-signal',
    "priority" TEXT NOT NULL DEFAULT 'none',
    "owner_user_id" TEXT,
    "lead_team_id" TEXT,
    "start_date" BIGINT,
    "target_date" BIGINT,
    "start_date_precision" TEXT NOT NULL DEFAULT 'day',
    "target_date_precision" TEXT NOT NULL DEFAULT 'day',
    "parent_initiative_id" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "archived_at" BIGINT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_initiatives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_initiative_projects" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "initiative_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_initiative_projects_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_initiatives_tenant_id_status_idx" ON "projects_initiatives"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "projects_initiatives_tenant_id_parent_initiative_id_idx" ON "projects_initiatives"("tenant_id", "parent_initiative_id");

-- CreateIndex
CREATE INDEX "projects_initiatives_tenant_id_owner_user_id_idx" ON "projects_initiatives"("tenant_id", "owner_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_initiatives_tenant_id_id_key" ON "projects_initiatives"("tenant_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_initiatives_tenant_id_slug_key" ON "projects_initiatives"("tenant_id", "slug");

-- CreateIndex
CREATE INDEX "projects_initiative_projects_tenant_id_project_id_idx" ON "projects_initiative_projects"("tenant_id", "project_id");

-- CreateIndex
CREATE INDEX "projects_initiative_projects_tenant_id_initiative_id_positi_idx" ON "projects_initiative_projects"("tenant_id", "initiative_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "projects_initiative_projects_initiative_id_project_id_key" ON "projects_initiative_projects"("initiative_id", "project_id");

-- AddForeignKey
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_tenant_id_lead_team_id_fkey" FOREIGN KEY ("tenant_id", "lead_team_id") REFERENCES "projects_teams"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_tenant_id_parent_initiative_id_fkey" FOREIGN KEY ("tenant_id", "parent_initiative_id") REFERENCES "projects_initiatives"("tenant_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_initiative_projects" ADD CONSTRAINT "projects_initiative_projects_tenant_id_initiative_id_fkey" FOREIGN KEY ("tenant_id", "initiative_id") REFERENCES "projects_initiatives"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_initiative_projects" ADD CONSTRAINT "projects_initiative_projects_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Closed vocabularies, matching the Project columns.
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_status_check" CHECK ("status" IN ('proposed','planned','active','completed','canceled'));
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_health_check" CHECK ("health" IN ('no-signal','on-track','at-risk','off-track'));
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_priority_check" CHECK ("priority" IN ('none','low','medium','high','urgent'));
ALTER TABLE "projects_initiatives" ADD CONSTRAINT "projects_initiatives_no_self_parent_check" CHECK ("parent_initiative_id" IS NULL OR "parent_initiative_id" <> "id");
