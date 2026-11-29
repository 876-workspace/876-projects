-- AlterTable
ALTER TABLE "projects_goals" ADD COLUMN "parent_goal_id" TEXT;

-- CreateIndex
CREATE INDEX "projects_goals_tenant_id_parent_goal_id_idx" ON "projects_goals"("tenant_id", "parent_goal_id");

-- AddForeignKey
ALTER TABLE "projects_goals" ADD CONSTRAINT "projects_goals_parent_goal_id_fkey" FOREIGN KEY ("parent_goal_id") REFERENCES "projects_goals"("id") ON DELETE SET NULL ON UPDATE CASCADE;
