-- M21 Tier 1 completion gate: projects opt in to hard-gating Run
-- completion on unresolved Tier 1 (contract) Docs obligations. Default
-- off; existing rows keep advisory behavior until they opt in.
ALTER TABLE "projects_project_development_policies" ADD COLUMN "docs_tier1_gate" BOOLEAN NOT NULL DEFAULT false;
