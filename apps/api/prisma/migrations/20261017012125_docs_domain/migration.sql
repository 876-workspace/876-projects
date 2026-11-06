-- DropForeignKey
ALTER TABLE "guidance_audits" DROP CONSTRAINT "guidance_audits_guidance_id_fkey";

-- DropForeignKey
ALTER TABLE "guidance_revisions" DROP CONSTRAINT "guidance_revisions_guidance_id_fkey";

-- DropIndex
DROP INDEX "projects_iclients_org_idx";

-- DropIndex
DROP INDEX "projects_time_entries_tenant_approval_start_idx";

-- DropIndex
DROP INDEX "projects_timesheets_tenant_user_status_idx";

-- AlterTable
ALTER TABLE "projects_ai_harnesses" ALTER COLUMN "capabilities" DROP DEFAULT;

-- AlterTable
ALTER TABLE "projects_ai_models" ALTER COLUMN "aliases" DROP DEFAULT;

-- AlterTable
ALTER TABLE "projects_custom_field_values" ALTER COLUMN "select_keys" DROP DEFAULT;

-- AlterTable
ALTER TABLE "projects_custom_module_record_values" ALTER COLUMN "select_keys" DROP DEFAULT;

-- AlterTable
ALTER TABLE "projects_milestone_custom_field_values" ALTER COLUMN "select_keys" DROP DEFAULT;

-- AlterTable
ALTER TABLE "projects_project_custom_field_values" ALTER COLUMN "select_keys" DROP DEFAULT;

-- CreateTable
CREATE TABLE "projects_docs_pages" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "entity_id" TEXT,
    "mode" TEXT NOT NULL,
    "audience" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'internal',
    "lifecycle" TEXT NOT NULL DEFAULT 'active',
    "parent_page_id" TEXT,
    "navigation_order" INTEGER,
    "published_revision_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_sections" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "owner" TEXT NOT NULL,
    "body_markdown" TEXT,
    "source_fingerprint" TEXT,
    "verified_revision" TEXT,
    "verified_at" BIGINT,
    "visibility" TEXT NOT NULL DEFAULT 'internal',
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_revisions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'draft',
    "run_id" TEXT,
    "execution_id" TEXT,
    "branch" TEXT,
    "pull_request_url" TEXT,
    "base_revision" TEXT,
    "head_revision" TEXT,
    "merge_revision" TEXT,
    "drafted_by_kind" TEXT NOT NULL,
    "drafted_by_id" TEXT,
    "created_at" BIGINT NOT NULL,
    "published_at" BIGINT,

    CONSTRAINT "projects_docs_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_revision_sections" (
    "id" TEXT NOT NULL,
    "revision_id" TEXT NOT NULL,
    "section_id" TEXT,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "owner" TEXT NOT NULL,
    "body_markdown" TEXT,
    "version" INTEGER NOT NULL,

    CONSTRAINT "projects_docs_revision_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_navigation" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "parent_id" TEXT,
    "category" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "projects_docs_navigation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_aliases" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_aliases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_obligations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "run_id" TEXT NOT NULL,
    "issue_id" TEXT,
    "entity_id" TEXT NOT NULL,
    "page_id" TEXT,
    "tier" INTEGER NOT NULL,
    "impact_kind" TEXT NOT NULL,
    "section_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "modes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "audiences" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source_revision" TEXT NOT NULL,
    "source_fingerprint" TEXT,
    "state" TEXT NOT NULL DEFAULT 'open',
    "reason" TEXT NOT NULL,
    "created_at" BIGINT NOT NULL,
    "resolved_at" BIGINT,

    CONSTRAINT "projects_docs_obligations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_attestations" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "obligation_id" TEXT NOT NULL,
    "section_keys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "reason" TEXT NOT NULL,
    "source_revision" TEXT NOT NULL,
    "fingerprint_reviewed" TEXT,
    "actor_kind" TEXT NOT NULL,
    "actor_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_attestations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_waivers" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "obligation_id" TEXT,
    "page_id" TEXT,
    "reason" TEXT NOT NULL,
    "granted_by_kind" TEXT NOT NULL,
    "granted_by_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_waivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_publications" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "revision_id" TEXT NOT NULL,
    "visibility" TEXT NOT NULL,
    "published_at" BIGINT NOT NULL,
    "published_by_kind" TEXT,
    "published_by_id" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_publications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_generated_sources" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "section_id" TEXT NOT NULL,
    "generator" TEXT NOT NULL,
    "generator_version" TEXT NOT NULL,
    "source_fingerprint" TEXT NOT NULL,
    "verified_sha" TEXT,
    "last_refreshed_at" BIGINT,

    CONSTRAINT "projects_docs_generated_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_docs_search_documents" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "section_id" TEXT,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_docs_search_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "projects_docs_pages_tenant_id_project_id_idx" ON "projects_docs_pages"("tenant_id", "project_id");

-- CreateIndex
CREATE INDEX "projects_docs_pages_tenant_id_project_id_entity_id_idx" ON "projects_docs_pages"("tenant_id", "project_id", "entity_id");

-- CreateIndex
CREATE INDEX "projects_docs_pages_tenant_id_project_id_lifecycle_idx" ON "projects_docs_pages"("tenant_id", "project_id", "lifecycle");

-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_pages_project_id_key_key" ON "projects_docs_pages"("project_id", "key");

-- CreateIndex
CREATE INDEX "projects_docs_sections_tenant_id_project_id_page_id_order_idx" ON "projects_docs_sections"("tenant_id", "project_id", "page_id", "order");

-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_sections_page_id_key_key" ON "projects_docs_sections"("page_id", "key");

-- CreateIndex
CREATE INDEX "projects_docs_revisions_tenant_id_project_id_page_id_create_idx" ON "projects_docs_revisions"("tenant_id", "project_id", "page_id", "created_at");

-- CreateIndex
CREATE INDEX "projects_docs_revisions_tenant_id_project_id_run_id_idx" ON "projects_docs_revisions"("tenant_id", "project_id", "run_id");

-- CreateIndex
CREATE INDEX "projects_docs_revisions_tenant_id_project_id_state_idx" ON "projects_docs_revisions"("tenant_id", "project_id", "state");

-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_revision_sections_revision_id_key_key" ON "projects_docs_revision_sections"("revision_id", "key");

-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_navigation_page_id_key" ON "projects_docs_navigation"("page_id");

-- CreateIndex
CREATE INDEX "projects_docs_navigation_tenant_id_project_id_order_idx" ON "projects_docs_navigation"("tenant_id", "project_id", "order");

-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_aliases_project_id_alias_key" ON "projects_docs_aliases"("project_id", "alias");

-- CreateIndex
CREATE INDEX "projects_docs_obligations_tenant_id_project_id_run_id_idx" ON "projects_docs_obligations"("tenant_id", "project_id", "run_id");

-- CreateIndex
CREATE INDEX "projects_docs_obligations_tenant_id_project_id_state_idx" ON "projects_docs_obligations"("tenant_id", "project_id", "state");

-- CreateIndex
CREATE INDEX "projects_docs_obligations_tenant_id_project_id_entity_id_idx" ON "projects_docs_obligations"("tenant_id", "project_id", "entity_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_attestations_obligation_id_key" ON "projects_docs_attestations"("obligation_id");

-- CreateIndex
CREATE INDEX "projects_docs_waivers_tenant_id_project_id_obligation_id_idx" ON "projects_docs_waivers"("tenant_id", "project_id", "obligation_id");

-- CreateIndex
CREATE INDEX "projects_docs_publications_tenant_id_project_id_page_id_pub_idx" ON "projects_docs_publications"("tenant_id", "project_id", "page_id", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "projects_docs_generated_sources_section_id_key" ON "projects_docs_generated_sources"("section_id");

-- CreateIndex
CREATE INDEX "projects_docs_search_documents_tenant_id_project_id_idx" ON "projects_docs_search_documents"("tenant_id", "project_id");

-- CreateIndex
CREATE INDEX "projects_docs_search_documents_tenant_id_project_id_page_id_idx" ON "projects_docs_search_documents"("tenant_id", "project_id", "page_id", "section_id");

-- RenameForeignKey
ALTER TABLE "projects_acceptance_criteria" RENAME CONSTRAINT "projects_acceptance_criteria_issue_fk" TO "projects_acceptance_criteria_issue_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_acceptance_criteria" RENAME CONSTRAINT "projects_acceptance_criteria_tenant_fk" TO "projects_acceptance_criteria_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_ai_model_route_pricing" RENAME CONSTRAINT "projects_ai_pricing_model_fkey" TO "projects_ai_model_route_pricing_model_key_fkey";

-- RenameForeignKey
ALTER TABLE "projects_ai_model_route_pricing" RENAME CONSTRAINT "projects_ai_pricing_provider_fkey" TO "projects_ai_model_route_pricing_provider_key_fkey";

-- RenameForeignKey
ALTER TABLE "projects_ai_model_route_pricing" RENAME CONSTRAINT "projects_ai_pricing_route_fkey" TO "projects_ai_model_route_pricing_route_key_fkey";

-- RenameForeignKey
ALTER TABLE "projects_ai_model_route_pricing" RENAME CONSTRAINT "projects_ai_pricing_source_fkey" TO "projects_ai_model_route_pricing_source_key_fkey";

-- RenameForeignKey
ALTER TABLE "projects_attachment_links" RENAME CONSTRAINT "projects_attachment_links_project_fkey" TO "projects_attachment_links_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_attachment_links" RENAME CONSTRAINT "projects_attachment_links_tenant_fkey" TO "projects_attachment_links_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_automation_events" RENAME CONSTRAINT "projects_automation_events_tenant_fkey" TO "projects_automation_events_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_automation_rules" RENAME CONSTRAINT "projects_automation_rules_tenant_fkey" TO "projects_automation_rules_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_automation_runs" RENAME CONSTRAINT "projects_automation_runs_event_fkey" TO "projects_automation_runs_event_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_automation_runs" RENAME CONSTRAINT "projects_automation_runs_rule_fkey" TO "projects_automation_runs_rule_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_automation_runs" RENAME CONSTRAINT "projects_automation_runs_tenant_fkey" TO "projects_automation_runs_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_budgets" RENAME CONSTRAINT "projects_budgets_milestone_fkey" TO "projects_budgets_milestone_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_budgets" RENAME CONSTRAINT "projects_budgets_project_fkey" TO "projects_budgets_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_budgets" RENAME CONSTRAINT "projects_budgets_tenant_fkey" TO "projects_budgets_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_client_grants" RENAME CONSTRAINT "projects_client_grants_project_fkey" TO "projects_client_grants_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_client_grants" RENAME CONSTRAINT "projects_client_grants_tenant_fkey" TO "projects_client_grants_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_fields" RENAME CONSTRAINT "projects_custom_module_fields_module_fkey" TO "projects_custom_module_fields_module_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_fields" RENAME CONSTRAINT "projects_custom_module_fields_tenant_fkey" TO "projects_custom_module_fields_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_links" RENAME CONSTRAINT "projects_custom_module_links_source_fkey" TO "projects_custom_module_links_source_record_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_links" RENAME CONSTRAINT "projects_custom_module_links_tenant_fkey" TO "projects_custom_module_links_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_record_values" RENAME CONSTRAINT "projects_custom_module_record_values_field_fkey" TO "projects_custom_module_record_values_field_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_record_values" RENAME CONSTRAINT "projects_custom_module_record_values_record_fkey" TO "projects_custom_module_record_values_record_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_record_values" RENAME CONSTRAINT "projects_custom_module_record_values_tenant_fkey" TO "projects_custom_module_record_values_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_records" RENAME CONSTRAINT "projects_custom_module_records_module_fkey" TO "projects_custom_module_records_module_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_records" RENAME CONSTRAINT "projects_custom_module_records_tenant_fkey" TO "projects_custom_module_records_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_statuses" RENAME CONSTRAINT "projects_custom_module_statuses_module_fkey" TO "projects_custom_module_statuses_module_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_module_statuses" RENAME CONSTRAINT "projects_custom_module_statuses_tenant_fkey" TO "projects_custom_module_statuses_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_custom_modules" RENAME CONSTRAINT "projects_custom_modules_tenant_fkey" TO "projects_custom_modules_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_dashboard_widgets" RENAME CONSTRAINT "projects_dashboard_widgets_module_fkey" TO "projects_dashboard_widgets_module_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_dashboard_widgets" RENAME CONSTRAINT "projects_dashboard_widgets_tenant_fkey" TO "projects_dashboard_widgets_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_discussion_post_edits" RENAME CONSTRAINT "projects_discussion_post_edits_post_fkey" TO "projects_discussion_post_edits_post_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_discussion_post_edits" RENAME CONSTRAINT "projects_discussion_post_edits_tenant_fkey" TO "projects_discussion_post_edits_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_discussion_posts" RENAME CONSTRAINT "projects_discussion_posts_discussion_fkey" TO "projects_discussion_posts_discussion_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_discussion_posts" RENAME CONSTRAINT "projects_discussion_posts_tenant_fkey" TO "projects_discussion_posts_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_discussions" RENAME CONSTRAINT "projects_discussions_project_fkey" TO "projects_discussions_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_discussions" RENAME CONSTRAINT "projects_discussions_tenant_fkey" TO "projects_discussions_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_followers" RENAME CONSTRAINT "projects_followers_tenant_fkey" TO "projects_followers_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_import_job_rows" RENAME CONSTRAINT "projects_impr_job_fk" TO "projects_import_job_rows_job_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_import_job_rows" RENAME CONSTRAINT "projects_impr_tenant_fk" TO "projects_import_job_rows_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_import_jobs" RENAME CONSTRAINT "projects_impj_tenant_fk" TO "projects_import_jobs_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_integration_clients" RENAME CONSTRAINT "projects_iclients_tenant_fk" TO "projects_integration_clients_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_layouts" RENAME CONSTRAINT "projects_layouts_tenant_fkey" TO "projects_layouts_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_member_capacity" RENAME CONSTRAINT "projects_member_capacity_tenant_fkey" TO "projects_member_capacity_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_notifications" RENAME CONSTRAINT "projects_notifications_tenant_fkey" TO "projects_notifications_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_organization_modules" RENAME CONSTRAINT "projects_organization_modules_tenant_fk" TO "projects_organization_modules_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_baseline_items" RENAME CONSTRAINT "projects_baseline_items_baseline_fkey" TO "projects_project_baseline_items_baseline_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_baseline_items" RENAME CONSTRAINT "projects_baseline_items_issue_fkey" TO "projects_project_baseline_items_issue_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_baseline_items" RENAME CONSTRAINT "projects_baseline_items_tenant_fkey" TO "projects_project_baseline_items_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_baselines" RENAME CONSTRAINT "projects_baselines_project_id_fkey" TO "projects_project_baselines_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_baselines" RENAME CONSTRAINT "projects_baselines_tenant_id_fkey" TO "projects_project_baselines_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_billing" RENAME CONSTRAINT "projects_project_billing_project_fkey" TO "projects_project_billing_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_billing" RENAME CONSTRAINT "projects_project_billing_tenant_fkey" TO "projects_project_billing_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_custom_field_values" RENAME CONSTRAINT "projects_project_custom_field_values_field_fkey" TO "projects_project_custom_field_values_field_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_custom_field_values" RENAME CONSTRAINT "projects_project_custom_field_values_project_fkey" TO "projects_project_custom_field_values_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_custom_field_values" RENAME CONSTRAINT "projects_project_custom_field_values_tenant_fkey" TO "projects_project_custom_field_values_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_custom_fields" RENAME CONSTRAINT "projects_project_custom_fields_tenant_fkey" TO "projects_project_custom_fields_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_development_policies" RENAME CONSTRAINT "projects_project_development_policies_project_fkey" TO "projects_project_development_policies_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_development_policies" RENAME CONSTRAINT "projects_project_development_policies_tenant_fkey" TO "projects_project_development_policies_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_repositories" RENAME CONSTRAINT "projects_project_repositories_project_fk" TO "projects_project_repositories_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_repositories" RENAME CONSTRAINT "projects_project_repositories_repository_fk" TO "projects_project_repositories_repository_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_repositories" RENAME CONSTRAINT "projects_project_repositories_tenant_fk" TO "projects_project_repositories_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_template_instantiations" RENAME CONSTRAINT "projects_tpl_inst_project_fkey" TO "projects_project_template_instantiations_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_template_instantiations" RENAME CONSTRAINT "projects_tpl_inst_template_fkey" TO "projects_project_template_instantiations_template_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_template_instantiations" RENAME CONSTRAINT "projects_tpl_inst_tenant_fkey" TO "projects_project_template_instantiations_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_template_versions" RENAME CONSTRAINT "projects_tpl_versions_template_fkey" TO "projects_project_template_versions_template_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_template_versions" RENAME CONSTRAINT "projects_tpl_versions_tenant_fkey" TO "projects_project_template_versions_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_templates" RENAME CONSTRAINT "projects_project_templates_tenant_fkey" TO "projects_project_templates_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_project_templates" RENAME CONSTRAINT "projects_tpl_source_project_fkey" TO "projects_project_templates_source_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_rates" RENAME CONSTRAINT "projects_rates_project_fkey" TO "projects_rates_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_rates" RENAME CONSTRAINT "projects_rates_tenant_fkey" TO "projects_rates_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_repositories" RENAME CONSTRAINT "projects_repositories_tenant_fk" TO "projects_repositories_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_time_entries" RENAME CONSTRAINT "projects_time_entries_milestone_fkey" TO "projects_time_entries_milestone_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_time_entries" RENAME CONSTRAINT "projects_time_entries_task_list_fkey" TO "projects_time_entries_task_list_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_time_entries" RENAME CONSTRAINT "projects_time_entries_timesheet_fkey" TO "projects_time_entries_timesheet_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_timesheet_events" RENAME CONSTRAINT "projects_timesheet_events_tenant_fkey" TO "projects_timesheet_events_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_timesheet_events" RENAME CONSTRAINT "projects_timesheet_events_timesheet_fkey" TO "projects_timesheet_events_timesheet_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_webhook_deliveries" RENAME CONSTRAINT "projects_whdl_endpoint_fk" TO "projects_webhook_deliveries_endpoint_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_webhook_deliveries" RENAME CONSTRAINT "projects_whdl_tenant_fk" TO "projects_webhook_deliveries_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_webhook_endpoints" RENAME CONSTRAINT "projects_whep_tenant_fk" TO "projects_webhook_endpoints_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_wiki_pages" RENAME CONSTRAINT "projects_wiki_pages_parent_fkey" TO "projects_wiki_pages_parent_page_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_wiki_pages" RENAME CONSTRAINT "projects_wiki_pages_project_fkey" TO "projects_wiki_pages_project_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_wiki_pages" RENAME CONSTRAINT "projects_wiki_pages_tenant_fkey" TO "projects_wiki_pages_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_wiki_revisions" RENAME CONSTRAINT "projects_wiki_revisions_page_fkey" TO "projects_wiki_revisions_page_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_wiki_revisions" RENAME CONSTRAINT "projects_wiki_revisions_tenant_fkey" TO "projects_wiki_revisions_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "projects_workflow_transitions" RENAME CONSTRAINT "projects_workflow_transitions_tenant_fkey" TO "projects_workflow_transitions_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "work_item_development_links" RENAME CONSTRAINT "work_item_development_links_repository_fk" TO "work_item_development_links_repository_id_fkey";

-- RenameForeignKey
ALTER TABLE "work_item_development_links" RENAME CONSTRAINT "work_item_development_links_tenant_fk" TO "work_item_development_links_tenant_id_fkey";

-- RenameForeignKey
ALTER TABLE "work_item_development_links" RENAME CONSTRAINT "work_item_development_links_work_item_fk" TO "work_item_development_links_work_item_id_fkey";

-- AddForeignKey
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_author_execution_id_fkey" FOREIGN KEY ("author_execution_id") REFERENCES "projects_executions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_pages" ADD CONSTRAINT "projects_docs_pages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_pages" ADD CONSTRAINT "projects_docs_pages_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_pages" ADD CONSTRAINT "projects_docs_pages_entity_id_fkey" FOREIGN KEY ("entity_id") REFERENCES "projects_software_entities"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_pages" ADD CONSTRAINT "projects_docs_pages_parent_page_id_fkey" FOREIGN KEY ("parent_page_id") REFERENCES "projects_docs_pages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_sections" ADD CONSTRAINT "projects_docs_sections_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_sections" ADD CONSTRAINT "projects_docs_sections_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_sections" ADD CONSTRAINT "projects_docs_sections_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_revisions" ADD CONSTRAINT "projects_docs_revisions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_revisions" ADD CONSTRAINT "projects_docs_revisions_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_revisions" ADD CONSTRAINT "projects_docs_revisions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_revision_sections" ADD CONSTRAINT "projects_docs_revision_sections_revision_id_fkey" FOREIGN KEY ("revision_id") REFERENCES "projects_docs_revisions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_navigation" ADD CONSTRAINT "projects_docs_navigation_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_navigation" ADD CONSTRAINT "projects_docs_navigation_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_navigation" ADD CONSTRAINT "projects_docs_navigation_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_navigation" ADD CONSTRAINT "projects_docs_navigation_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "projects_docs_navigation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_aliases" ADD CONSTRAINT "projects_docs_aliases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_aliases" ADD CONSTRAINT "projects_docs_aliases_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_aliases" ADD CONSTRAINT "projects_docs_aliases_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_obligations" ADD CONSTRAINT "projects_docs_obligations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_obligations" ADD CONSTRAINT "projects_docs_obligations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_attestations" ADD CONSTRAINT "projects_docs_attestations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_attestations" ADD CONSTRAINT "projects_docs_attestations_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_attestations" ADD CONSTRAINT "projects_docs_attestations_obligation_id_fkey" FOREIGN KEY ("obligation_id") REFERENCES "projects_docs_obligations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_waivers" ADD CONSTRAINT "projects_docs_waivers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_waivers" ADD CONSTRAINT "projects_docs_waivers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_waivers" ADD CONSTRAINT "projects_docs_waivers_obligation_id_fkey" FOREIGN KEY ("obligation_id") REFERENCES "projects_docs_obligations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_publications" ADD CONSTRAINT "projects_docs_publications_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_generated_sources" ADD CONSTRAINT "projects_docs_generated_sources_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_generated_sources" ADD CONSTRAINT "projects_docs_generated_sources_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_generated_sources" ADD CONSTRAINT "projects_docs_generated_sources_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "projects_docs_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_search_documents" ADD CONSTRAINT "projects_docs_search_documents_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_search_documents" ADD CONSTRAINT "projects_docs_search_documents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_docs_search_documents" ADD CONSTRAINT "projects_docs_search_documents_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "projects_docs_pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guidance_revisions" ADD CONSTRAINT "guidance_revisions_guidance_id_fkey" FOREIGN KEY ("guidance_id") REFERENCES "guidance_artifacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guidance_audits" ADD CONSTRAINT "guidance_audits_guidance_id_fkey" FOREIGN KEY ("guidance_id") REFERENCES "guidance_artifacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "projects_acceptance_criteria_tenant_issue_idx" RENAME TO "projects_acceptance_criteria_tenant_id_issue_id_idx";

-- RenameIndex
ALTER INDEX "projects_agent_trace_artifacts_tenant_id_capture_status_updated" RENAME TO "projects_agent_trace_artifacts_tenant_id_capture_status_upd_idx";

-- RenameIndex
ALTER INDEX "projects_agent_trace_artifacts_tenant_id_harness_session_id_cap" RENAME TO "projects_agent_trace_artifacts_tenant_id_harness_session_id_key";

-- RenameIndex
ALTER INDEX "projects_agent_transcript_segments_tenant_id_run_id_started_at_" RENAME TO "projects_agent_transcript_segments_tenant_id_run_id_started_idx";

-- RenameIndex
ALTER INDEX "projects_agent_transcript_segments_transcript_id_run_id_executi" RENAME TO "projects_agent_transcript_segments_transcript_id_run_id_exe_key";

-- RenameIndex
ALTER INDEX "projects_agent_transcripts_tenant_id_capture_status_updated_at_" RENAME TO "projects_agent_transcripts_tenant_id_capture_status_updated_idx";

-- RenameIndex
ALTER INDEX "projects_agent_transcripts_tenant_id_harness_session_id_capture" RENAME TO "projects_agent_transcripts_tenant_id_harness_session_id_cap_key";

-- RenameIndex
ALTER INDEX "projects_ai_ext_refs_entity_source_ext_key" RENAME TO "projects_ai_catalog_external_refs_entity_type_source_key_ex_key";

-- RenameIndex
ALTER INDEX "projects_ai_model_orgs_model_org_role_key" RENAME TO "projects_ai_model_organizations_model_key_organization_key__key";

-- RenameIndex
ALTER INDEX "projects_ai_pricing_model_route_from_idx" RENAME TO "projects_ai_model_route_pricing_model_key_route_key_effecti_idx";

-- RenameIndex
ALTER INDEX "projects_attachment_links_tenant_project_idx" RENAME TO "projects_attachment_links_tenant_id_project_id_idx";

-- RenameIndex
ALTER INDEX "projects_client_grants_tenant_user_idx" RENAME TO "projects_client_grants_tenant_id_user_id_idx";

-- RenameIndex
ALTER INDEX "projects_client_grants_unique" RENAME TO "projects_client_grants_tenant_id_project_id_user_id_key";

-- RenameIndex
ALTER INDEX "projects_discussion_post_edits_post_idx" RENAME TO "projects_discussion_post_edits_post_id_created_at_idx";

-- RenameIndex
ALTER INDEX "projects_discussion_posts_discussion_idx" RENAME TO "projects_discussion_posts_discussion_id_created_at_idx";

-- RenameIndex
ALTER INDEX "projects_discussions_tenant_project_idx" RENAME TO "projects_discussions_tenant_id_project_id_idx";

-- RenameIndex
ALTER INDEX "projects_followers_tenant_user_idx" RENAME TO "projects_followers_tenant_id_user_id_idx";

-- RenameIndex
ALTER INDEX "projects_followers_unique" RENAME TO "projects_followers_tenant_id_subject_type_subject_id_user_i_key";

-- RenameIndex
ALTER INDEX "projects_milestone_acceptance_criteria_tenant_id_milestone_id_p" RENAME TO "projects_milestone_acceptance_criteria_tenant_id_milestone__idx";

-- RenameIndex
ALTER INDEX "projects_milestone_custom_field_values_milestone_id_field_id_ke" RENAME TO "projects_milestone_custom_field_values_milestone_id_field_i_key";

-- RenameIndex
ALTER INDEX "projects_organization_modules_tenant_idx" RENAME TO "projects_organization_modules_tenant_id_idx";

-- RenameIndex
ALTER INDEX "projects_organization_modules_tenant_module_key" RENAME TO "projects_organization_modules_tenant_id_module_key";

-- RenameIndex
ALTER INDEX "projects_project_billing_project_idx" RENAME TO "projects_project_billing_project_id_key";

-- RenameIndex
ALTER INDEX "projects_project_development_policies_tenant_tracking_idx" RENAME TO "projects_project_development_policies_tenant_id_tracking_mo_idx";

-- RenameIndex
ALTER INDEX "projects_project_repositories_project_repository_key" RENAME TO "projects_project_repositories_project_id_repository_id_key";

-- RenameIndex
ALTER INDEX "projects_project_repositories_tenant_project_idx" RENAME TO "projects_project_repositories_tenant_id_project_id_idx";

-- RenameIndex
ALTER INDEX "projects_repositories_tenant_name_idx" RENAME TO "projects_repositories_tenant_id_name_idx";

-- RenameIndex
ALTER INDEX "projects_runtime_admission_ev_tenant_id_execution_id_observ_key" RENAME TO "projects_runtime_admission_evidence_tenant_id_execution_id__key";

-- RenameIndex
ALTER INDEX "projects_runtime_admission_evidence_execution_idx" RENAME TO "projects_runtime_admission_evidence_tenant_id_execution_id__idx";

-- RenameIndex
ALTER INDEX "projects_runtime_admission_segments_execution_idx" RENAME TO "projects_runtime_admission_segments_tenant_id_execution_id__idx";

-- RenameIndex
ALTER INDEX "projects_runtime_commit_attes_tenant_id_project_id_commit_s_key" RENAME TO "projects_runtime_commit_attestations_tenant_id_project_id_c_key";

-- RenameIndex
ALTER INDEX "projects_runtime_commit_prove_tenant_id_project_id_commit_s_key" RENAME TO "projects_runtime_commit_provenance_tenant_id_project_id_com_key";

-- RenameIndex
ALTER INDEX "projects_runtime_harness_cert_tenant_id_harness_key_exact_v_key" RENAME TO "projects_runtime_harness_certifications_tenant_id_harness_k_key";

-- RenameIndex
ALTER INDEX "projects_wiki_pages_issue_plan_idx" RENAME TO "projects_wiki_pages_tenant_id_issue_id_kind_plan_status_idx";

-- RenameIndex
ALTER INDEX "projects_wiki_pages_project_slug_uidx" RENAME TO "projects_wiki_pages_project_id_slug_key";

-- RenameIndex
ALTER INDEX "projects_wiki_pages_tenant_project_idx" RENAME TO "projects_wiki_pages_tenant_id_project_id_idx";

-- RenameIndex
ALTER INDEX "projects_wiki_revisions_page_idx" RENAME TO "projects_wiki_revisions_page_id_created_at_idx";

-- RenameIndex
ALTER INDEX "reconciliation_obligations_due_idx" RENAME TO "reconciliation_obligations_status_next_attempt_at_claimed_u_idx";

-- RenameIndex
ALTER INDEX "work_item_development_links_tenant_work_item_idx" RENAME TO "work_item_development_links_tenant_id_work_item_id_idx";

-- RenameIndex
ALTER INDEX "work_item_development_links_work_item_kind_external_id_key" RENAME TO "work_item_development_links_work_item_id_kind_external_id_key";

