ALTER TABLE "projects_projects"
ADD COLUMN "dependency_conflict_mode" TEXT NOT NULL DEFAULT 'off',
ADD CONSTRAINT "projects_dependency_conflict_mode_check"
CHECK ("dependency_conflict_mode" IN ('off', 'advisory', 'strict'));
