ALTER TABLE "projects_briefs" DROP CONSTRAINT "projects_briefs_kind_check";
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_kind_check"
  CHECK ("kind" IN ('research', 'design', 'plan', 'implementation', 'review', 'verification', 'documentation', 'other'));
