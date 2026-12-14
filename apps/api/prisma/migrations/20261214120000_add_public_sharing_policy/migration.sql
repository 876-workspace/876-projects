ALTER TABLE "projects_tenants"
  ADD COLUMN "public_sharing_mode" TEXT NOT NULL DEFAULT 'allow',
  ADD COLUMN "public_sharing_team_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD CONSTRAINT "projects_public_sharing_mode_valid" CHECK (
    ("public_sharing_mode" IN ('allow', 'off') AND cardinality("public_sharing_team_ids") = 0) OR
    ("public_sharing_mode" = 'approved-lead-teams' AND cardinality("public_sharing_team_ids") BETWEEN 1 AND 50)
  );
