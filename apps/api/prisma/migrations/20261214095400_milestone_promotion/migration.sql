CREATE TABLE "projects_milestone_promotions" (
  "tenant_id" TEXT NOT NULL,
  "goal_id" TEXT NOT NULL,
  "source_project_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL UNIQUE,
  "created_by_user_id" TEXT NOT NULL,
  "created_at" BIGINT NOT NULL,
  PRIMARY KEY ("tenant_id", "goal_id"),
  FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE "projects_milestone_promotion_moves" (
  "tenant_id" TEXT NOT NULL,
  "goal_id" TEXT NOT NULL,
  "issue_id" TEXT NOT NULL,
  "reviewed_revision" INTEGER NOT NULL,
  "original_identifier" TEXT NOT NULL,
  "current_identifier" TEXT,
  "status" TEXT NOT NULL DEFAULT 'pending',
  "note" TEXT,
  PRIMARY KEY ("tenant_id", "goal_id", "issue_id"),
  FOREIGN KEY ("tenant_id","goal_id")
    REFERENCES "projects_milestone_promotions"("tenant_id","goal_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "milestone_promotion_moves_status_check" CHECK ("status" IN ('pending','blocked','moved'))
);
