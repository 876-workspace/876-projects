ALTER TABLE "projects_issue_dependencies"
ADD COLUMN "satisfied_when" TEXT NOT NULL DEFAULT 'completed',
ADD CONSTRAINT "projects_issue_dependencies_satisfied_when_check"
CHECK ("satisfied_when" IN ('completed', 'merged', 'deployed', 'accepted'));
