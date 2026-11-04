ALTER TABLE "projects_briefs" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'implementation';
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_kind_check"
  CHECK ("kind" IN ('research', 'design', 'plan', 'implementation', 'review', 'verification', 'other'));
