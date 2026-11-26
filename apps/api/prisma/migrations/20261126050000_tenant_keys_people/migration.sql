-- People: tenant-safe composite keys and covering indexes (PROJ-139 Phase 3, subject 5 of 6)

-- New tenant columns, filled from the parent row
ALTER TABLE "projects_team_membership_sources" ADD COLUMN "tenant_id" TEXT;
UPDATE "projects_team_membership_sources" c SET "tenant_id" = p."tenant_id" FROM "projects_team_memberships" p WHERE p."id" = c."team_membership_id";
ALTER TABLE "projects_team_membership_sources" ALTER COLUMN "tenant_id" SET NOT NULL;

-- Single-column parent links are replaced by (tenant_id, parent_id) keys
ALTER TABLE "projects_event_links" DROP CONSTRAINT "projects_event_links_project_id_fkey";
ALTER TABLE "projects_event_links" DROP CONSTRAINT "projects_event_links_goal_id_fkey";
ALTER TABLE "projects_event_links" DROP CONSTRAINT "projects_event_links_issue_id_fkey";
ALTER TABLE "projects_project_custom_field_values" DROP CONSTRAINT "projects_project_custom_field_values_project_id_fkey";
ALTER TABLE "projects_project_custom_field_values" DROP CONSTRAINT "projects_project_custom_field_values_field_id_fkey";
ALTER TABLE "projects_team_membership_sources" DROP CONSTRAINT "projects_team_membership_sources_team_membership_id_fkey";
ALTER TABLE "projects_time_entries" DROP CONSTRAINT "projects_time_entries_project_id_fkey";
ALTER TABLE "projects_time_entries" DROP CONSTRAINT "projects_time_entries_issue_id_fkey";
ALTER TABLE "projects_time_entries" DROP CONSTRAINT "projects_time_entries_goal_id_fkey";
ALTER TABLE "projects_time_entries" DROP CONSTRAINT "projects_time_entries_task_list_id_fkey";
ALTER TABLE "projects_time_entries" DROP CONSTRAINT "projects_time_entries_timesheet_id_fkey";
ALTER TABLE "projects_timesheet_events" DROP CONSTRAINT "projects_timesheet_events_timesheet_id_fkey";

CREATE INDEX "projects_event_links_tenant_id_goal_id_idx" ON "projects_event_links"("tenant_id", "goal_id");
CREATE INDEX "projects_event_links_tenant_id_issue_id_idx" ON "projects_event_links"("tenant_id", "issue_id");
CREATE UNIQUE INDEX "projects_project_custom_fields_tenant_id_id_key" ON "projects_project_custom_fields"("tenant_id", "id");
CREATE INDEX "projects_project_custom_field_values_tenant_id_project_id_idx" ON "projects_project_custom_field_values"("tenant_id", "project_id");
CREATE INDEX "projects_team_memberships_tenant_id_team_id_idx" ON "projects_team_memberships"("tenant_id", "team_id");
CREATE UNIQUE INDEX "projects_team_memberships_tenant_id_id_key" ON "projects_team_memberships"("tenant_id", "id");
CREATE INDEX "projects_team_membership_sources_tenant_id_team_membership__idx" ON "projects_team_membership_sources"("tenant_id", "team_membership_id");
CREATE INDEX "projects_project_teams_tenant_id_project_id_idx" ON "projects_project_teams"("tenant_id", "project_id");
CREATE INDEX "projects_project_collaborators_tenant_id_project_id_idx" ON "projects_project_collaborators"("tenant_id", "project_id");
CREATE INDEX "projects_issue_identifier_aliases_tenant_id_issue_id_idx" ON "projects_issue_identifier_aliases"("tenant_id", "issue_id");
CREATE INDEX "projects_time_entries_tenant_id_goal_id_idx" ON "projects_time_entries"("tenant_id", "goal_id");
CREATE INDEX "projects_time_entries_tenant_id_task_list_id_idx" ON "projects_time_entries"("tenant_id", "task_list_id");
CREATE UNIQUE INDEX "projects_timesheets_tenant_id_id_key" ON "projects_timesheets"("tenant_id", "id");

-- ON DELETE SET NULL (column) clears only the parent column; Prisma cannot express it.
ALTER TABLE "projects_event_links" ADD CONSTRAINT "projects_event_links_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_event_links" ADD CONSTRAINT "projects_event_links_tenant_id_goal_id_fkey" FOREIGN KEY ("tenant_id", "goal_id") REFERENCES "projects_goals"("tenant_id", "id") ON DELETE SET NULL ("goal_id") ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_event_links" ADD CONSTRAINT "projects_event_links_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE SET NULL ("issue_id") ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_project_custom_field_values" ADD CONSTRAINT "projects_project_custom_field_values_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_project_custom_field_values" ADD CONSTRAINT "projects_project_custom_field_values_tenant_id_field_id_fkey" FOREIGN KEY ("tenant_id", "field_id") REFERENCES "projects_project_custom_fields"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_team_membership_sources" ADD CONSTRAINT "projects_team_membership_sources_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_team_membership_sources" ADD CONSTRAINT "projects_team_membership_sources_tenant_id_team_membership_fkey" FOREIGN KEY ("tenant_id", "team_membership_id") REFERENCES "projects_team_memberships"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_tenant_id_project_id_fkey" FOREIGN KEY ("tenant_id", "project_id") REFERENCES "projects_projects"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_tenant_id_issue_id_fkey" FOREIGN KEY ("tenant_id", "issue_id") REFERENCES "projects_issues"("tenant_id", "id") ON DELETE SET NULL ("issue_id") ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_tenant_id_goal_id_fkey" FOREIGN KEY ("tenant_id", "goal_id") REFERENCES "projects_goals"("tenant_id", "id") ON DELETE SET NULL ("goal_id") ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_tenant_id_task_list_id_fkey" FOREIGN KEY ("tenant_id", "task_list_id") REFERENCES "projects_task_lists"("tenant_id", "id") ON DELETE SET NULL ("task_list_id") ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_time_entries" ADD CONSTRAINT "projects_time_entries_tenant_id_timesheet_id_fkey" FOREIGN KEY ("tenant_id", "timesheet_id") REFERENCES "projects_timesheets"("tenant_id", "id") ON DELETE SET NULL ("timesheet_id") ON UPDATE CASCADE NOT VALID;
ALTER TABLE "projects_timesheet_events" ADD CONSTRAINT "projects_timesheet_events_tenant_id_timesheet_id_fkey" FOREIGN KEY ("tenant_id", "timesheet_id") REFERENCES "projects_timesheets"("tenant_id", "id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

ALTER TABLE "projects_event_links" VALIDATE CONSTRAINT "projects_event_links_tenant_id_project_id_fkey";
ALTER TABLE "projects_event_links" VALIDATE CONSTRAINT "projects_event_links_tenant_id_goal_id_fkey";
ALTER TABLE "projects_event_links" VALIDATE CONSTRAINT "projects_event_links_tenant_id_issue_id_fkey";
ALTER TABLE "projects_project_custom_field_values" VALIDATE CONSTRAINT "projects_project_custom_field_values_tenant_id_project_id_fkey";
ALTER TABLE "projects_project_custom_field_values" VALIDATE CONSTRAINT "projects_project_custom_field_values_tenant_id_field_id_fkey";
ALTER TABLE "projects_team_membership_sources" VALIDATE CONSTRAINT "projects_team_membership_sources_tenant_id_fkey";
ALTER TABLE "projects_team_membership_sources" VALIDATE CONSTRAINT "projects_team_membership_sources_tenant_id_team_membership_fkey";
ALTER TABLE "projects_time_entries" VALIDATE CONSTRAINT "projects_time_entries_tenant_id_project_id_fkey";
ALTER TABLE "projects_time_entries" VALIDATE CONSTRAINT "projects_time_entries_tenant_id_issue_id_fkey";
ALTER TABLE "projects_time_entries" VALIDATE CONSTRAINT "projects_time_entries_tenant_id_goal_id_fkey";
ALTER TABLE "projects_time_entries" VALIDATE CONSTRAINT "projects_time_entries_tenant_id_task_list_id_fkey";
ALTER TABLE "projects_time_entries" VALIDATE CONSTRAINT "projects_time_entries_tenant_id_timesheet_id_fkey";
ALTER TABLE "projects_timesheet_events" VALIDATE CONSTRAINT "projects_timesheet_events_tenant_id_timesheet_id_fkey";
