ALTER TABLE "projects_project_development_policies" ALTER COLUMN "docs_tier1_gate" SET DEFAULT true;
UPDATE "projects_project_development_policies" SET "docs_tier1_gate" = true WHERE "docs_tier1_gate" = false;
