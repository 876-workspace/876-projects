-- One roster (PROJ-97/99, Phase 11): ProjectCollaborator merges into ProjectMember.
-- A roster row names a person by Core user, Core membership, or both.

ALTER TABLE "projects_project_members" ADD COLUMN "membership_id" TEXT;
ALTER TABLE "projects_project_members" ALTER COLUMN "user_id" DROP NOT NULL;

-- A lead's user and membership are both known on the Project: pair them.
UPDATE "projects_project_members" m
SET "membership_id" = p."lead_membership_id"
FROM "projects_projects" p
WHERE p."tenant_id" = m."tenant_id" AND p."id" = m."project_id"
  AND p."lead_membership_id" IS NOT NULL AND p."lead_user_id" = m."user_id";

-- A collaborator the roster already holds keeps the collaborator's role (the lead record was canonical).
UPDATE "projects_project_members" m
SET "role" = c."role"
FROM "projects_project_collaborators" c
WHERE c."tenant_id" = m."tenant_id" AND c."project_id" = m."project_id"
  AND c."membership_id" = m."membership_id";

-- Every other collaborator becomes a roster row (the user is filled in when the person is next seen).
INSERT INTO "projects_project_members" ("id", "tenant_id", "project_id", "user_id", "membership_id", "role", "created_at")
SELECT
  CASE
    WHEN c."id" LIKE 'prjcol_%' THEN 'prjmem_' || substr(c."id", 8)
    ELSE 'prjmem_' || c."id"
  END,
  c."tenant_id",
  c."project_id",
  NULL,
  c."membership_id",
  c."role",
  c."created_at"
FROM "projects_project_collaborators" c
WHERE NOT EXISTS (
  SELECT 1 FROM "projects_project_members" m
  WHERE m."project_id" = c."project_id" AND m."membership_id" = c."membership_id"
);

DROP TABLE "projects_project_collaborators";

ALTER TABLE "projects_project_members"
  ADD CONSTRAINT "projects_project_members_person_check" CHECK ("user_id" IS NOT NULL OR "membership_id" IS NOT NULL);

CREATE UNIQUE INDEX "projects_project_members_tenant_id_id_key" ON "projects_project_members"("tenant_id", "id");
CREATE UNIQUE INDEX "projects_project_members_project_id_membership_id_key" ON "projects_project_members"("project_id", "membership_id");
CREATE INDEX "projects_project_members_tenant_id_membership_id_idx" ON "projects_project_members"("tenant_id", "membership_id");
