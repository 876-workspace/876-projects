ALTER TABLE "projects_projects"
ADD COLUMN "default_dependency_satisfied_when" TEXT NOT NULL DEFAULT 'completed',
ADD CONSTRAINT "projects_default_dependency_satisfied_when_check"
CHECK ("default_dependency_satisfied_when" IN ('completed', 'merged', 'deployed', 'accepted'));
