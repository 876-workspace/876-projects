CREATE TABLE "projects_delivery_approvals" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "project_id" TEXT NOT NULL,
  "goal_id" TEXT,
  "plan_id" TEXT,
  "plan_revision_id" TEXT,
  "covers_decisions" BOOLEAN NOT NULL,
  "covers_merges" BOOLEAN NOT NULL,
  "covers_deploy" BOOLEAN NOT NULL,
  "via" TEXT NOT NULL,
  "approved_by_user_id" TEXT NOT NULL,
  "recorded_by_execution_id" TEXT,
  "statement" TEXT,
  "created_at" BIGINT NOT NULL,
  "ended_at" BIGINT,
  "ended_by_user_id" TEXT,
  "end_reason" TEXT,
  CONSTRAINT "projects_delivery_approvals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "projects_delivery_approvals_one_target" CHECK (("goal_id" IS NULL) <> ("plan_id" IS NULL)),
  CONSTRAINT "projects_delivery_approvals_covers" CHECK ("covers_decisions" OR "covers_merges" OR "covers_deploy"),
  CONSTRAINT "projects_delivery_approvals_statement" CHECK ("statement" IS NULL OR char_length("statement") BETWEEN 1 AND 500),
  -- Words given in a chat cover the Decisions of one Plan and nothing else.
  CONSTRAINT "projects_delivery_approvals_via" CHECK (
    ("via" = 'web' AND "recorded_by_execution_id" IS NULL)
    OR (
      "via" = 'chat'
      AND "recorded_by_execution_id" IS NOT NULL
      AND "statement" IS NOT NULL
      AND "plan_id" IS NOT NULL
      AND "covers_decisions"
      AND NOT "covers_merges"
      AND NOT "covers_deploy"
    )
  ),
  CONSTRAINT "projects_delivery_approvals_end" CHECK (
    ("ended_at" IS NULL AND "end_reason" IS NULL AND "ended_by_user_id" IS NULL)
    OR ("ended_at" IS NOT NULL AND "end_reason" IS NOT NULL
      AND "end_reason" IN ('withdrawn', 'replaced', 'delivered', 'canceled'))
  )
);

CREATE UNIQUE INDEX "projects_delivery_approvals_tenant_id_id_key" ON "projects_delivery_approvals"("tenant_id", "id");
CREATE INDEX "projects_delivery_approvals_tenant_id_plan_id_created_at_idx" ON "projects_delivery_approvals"("tenant_id", "plan_id", "created_at");
CREATE INDEX "projects_delivery_approvals_tenant_id_goal_id_created_at_idx" ON "projects_delivery_approvals"("tenant_id", "goal_id", "created_at");
CREATE INDEX "projects_delivery_approvals_tenant_id_project_id_idx" ON "projects_delivery_approvals"("tenant_id", "project_id");
CREATE UNIQUE INDEX "projects_delivery_approvals_active_plan_key" ON "projects_delivery_approvals"("tenant_id", "plan_id") WHERE "ended_at" IS NULL AND "plan_id" IS NOT NULL;
CREATE UNIQUE INDEX "projects_delivery_approvals_active_goal_key" ON "projects_delivery_approvals"("tenant_id", "goal_id") WHERE "ended_at" IS NULL AND "goal_id" IS NOT NULL;

ALTER TABLE "projects_delivery_approvals" ADD CONSTRAINT "projects_delivery_approvals_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_delivery_approvals" ADD CONSTRAINT "projects_delivery_approvals_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_delivery_approvals" ADD CONSTRAINT "projects_delivery_approvals_tenant_id_goal_id_fkey" FOREIGN KEY ("tenant_id", "goal_id") REFERENCES "projects_goals"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "projects_delivery_approvals" ADD CONSTRAINT "projects_delivery_approvals_tenant_id_plan_id_fkey" FOREIGN KEY ("tenant_id", "plan_id") REFERENCES "projects_plans"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "projects_decisions"
  ADD COLUMN "accepted_via" TEXT,
  ADD COLUMN "approval_id" TEXT,
  ADD COLUMN "accepted_phase_id" TEXT,
  ADD COLUMN "accepted_revision" INTEGER;

-- Every writer that ends a Plan or a Goal ends its approval in the same
-- transaction.
CREATE FUNCTION projects_end_plan_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "projects_delivery_approvals"
     SET "ended_at" = floor(extract(epoch FROM clock_timestamp()))::bigint,
         "end_reason" = CASE WHEN NEW."status" = 'completed' THEN 'delivered' ELSE 'canceled' END
   WHERE "tenant_id" = NEW."tenant_id" AND "plan_id" = NEW."id" AND "ended_at" IS NULL;
  RETURN NULL;
END;
$$;
CREATE TRIGGER projects_plans_end_approval AFTER UPDATE OF "status" ON "projects_plans"
  FOR EACH ROW WHEN (NEW."status" IN ('completed', 'superseded'))
  EXECUTE FUNCTION projects_end_plan_approval();

CREATE FUNCTION projects_end_goal_approval() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "projects_delivery_approvals"
     SET "ended_at" = floor(extract(epoch FROM clock_timestamp()))::bigint,
         "end_reason" = CASE WHEN NEW."status" = 'completed' AND NEW."deleted_at" IS NULL THEN 'delivered' ELSE 'canceled' END
   WHERE "tenant_id" = NEW."tenant_id" AND "goal_id" = NEW."id" AND "ended_at" IS NULL;
  RETURN NULL;
END;
$$;
CREATE TRIGGER projects_goals_end_approval AFTER UPDATE OF "status", "deleted_at" ON "projects_goals"
  FOR EACH ROW WHEN (NEW."status" IN ('completed', 'canceled') OR NEW."deleted_at" IS NOT NULL)
  EXECUTE FUNCTION projects_end_goal_approval();
