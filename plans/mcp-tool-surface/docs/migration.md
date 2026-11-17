# Move from a legacy tool to an operation

Every one of the 229 legacy MCP tools maps to one operation, one context or session action, or one `eight76` command.

The rows below are `plans/mcp-tool-surface/inventory.csv`, in file order. Route counts in that file are read 107, write 66, workflow 27, cli 18, context 8, and session 3.

The plan's draft counts were read 108, write 64, workflow 27, cli 19, context 8, and session 3. Two inventory notes record the moves that produce the counts above. `access_grant` left route `cli` and is `access_request.grant` on route `write`. `release_impact` was annotated read-only and is `release.assess_impact` on route `write`, because the handler can create an impact Goal.

Two operation ids are shared. `brief_context` and `execution_context` both map to `context.assignment`. `run_handoff` and `work_context_get` both map to `context.handoff`. `projects_context` chooses between them.

## All 229 rows

| Legacy tool | Operation or command | Route | Effect |
| --- | --- | --- | --- |
| `acceptance_criteria_create` | `acceptance_criteria.create` | `write` | `write` |
| `acceptance_criteria_delete` | `acceptance_criteria.delete` | `write` | `destructive` |
| `acceptance_criteria_get` | `acceptance_criteria.get` | `read` | `read` |
| `acceptance_criteria_list` | `acceptance_criteria.list` | `read` | `read` |
| `acceptance_criteria_update` | `acceptance_criteria.update` | `write` | `destructive` |
| `access_grant` | `access_request.grant` | `write` | `write` |
| `access_request` | `access_request.create` | `write` | `write` |
| `access_request_get` | `access_request.get` | `read` | `read` |
| `activity_list` | `activity.list` | `read` | `read` |
| `agent_routing_config` | `eight76 routing set` | `cli` | `write` |
| `agent_routing_get` | `eight76 routing show` | `cli` | `read` |
| `ai_catalog_attribution_resolve` | `eight76 catalog attribution` | `cli` | `read` |
| `ai_catalog_harness_get` | `eight76 catalog harness` | `cli` | `read` |
| `ai_catalog_harnesses_list` | `eight76 catalog harnesses` | `cli` | `read` |
| `ai_catalog_model_get` | `eight76 catalog model` | `cli` | `read` |
| `ai_catalog_models_list` | `eight76 catalog models` | `cli` | `read` |
| `ai_catalog_runtime_options_get` | `eight76 catalog runtime-options` | `cli` | `read` |
| `authorization_record` | `authorization.create` | `write` | `write` |
| `brief_context` | `context.assignment` | `context` | `write` |
| `briefs_create` | `brief.create` | `write` | `write` |
| `briefs_delete` | `brief.delete` | `write` | `destructive` |
| `briefs_get` | `brief.get` | `read` | `read` |
| `briefs_list` | `brief.list` | `read` | `read` |
| `briefs_update` | `brief.update` | `write` | `destructive` |
| `capture_create` | `capture.create` | `write` | `write` |
| `capture_develop_into_plan` | `capture.develop_into_plan` | `workflow` | `write` |
| `capture_promote` | `capture.promote` | `workflow` | `write` |
| `captures_list` | `capture.list` | `read` | `read` |
| `change_entry_create` | `change_entry.create` | `write` | `write` |
| `change_tour_get` | `change_tour.get` | `read` | `read` |
| `code_attribution_get` | `code_attribution.get` | `read` | `read` |
| `code_branch_create` | `code_branch.create` | `write` | `write` |
| `code_branch_name_get` | `code_branch.get_name` | `read` | `read` |
| `code_pull_request_get` | `code_pull_request.get` | `read` | `read` |
| `code_reconcile` | `code.reconcile` | `workflow` | `write` |
| `correction_create` | `correction.create` | `write` | `write` |
| `custom_modules_list` | `custom_module.list` | `read` | `read` |
| `custom_record_get` | `custom_record.get` | `read` | `read` |
| `custom_records_list` | `custom_record.list` | `read` | `read` |
| `cycle_get` | `cycle.get` | `read` | `read` |
| `cycles_list` | `cycle.list` | `read` | `read` |
| `decision_history` | `decision.history` | `read` | `read` |
| `decision_impact_get` | `decision_impact.get` | `read` | `read` |
| `decision_references_list` | `decision_reference.list` | `read` | `read` |
| `decision_references_update` | `decision_reference.update` | `write` | `destructive` |
| `decisions_create` | `decision.create` | `write` | `write` |
| `decisions_get` | `decision.get` | `read` | `read` |
| `decisions_list` | `decision.list` | `read` | `read` |
| `decisions_update` | `decision.update` | `write` | `destructive` |
| `delegate` | `delegate.start` | `workflow` | `write` |
| `delegation_cancel` | `delegate.cancel` | `workflow` | `destructive` |
| `delegation_status` | `delegation.get` | `read` | `read` |
| `delegation_wait` | `delegate.wait` | `workflow` | `read` |
| `deployment_record` | `deployment.create` | `write` | `write` |
| `deployment_rollback` | `eight76 deploy rollback` | `cli` | `destructive` |
| `development_policy_get` | `eight76 policy show` | `cli` | `read` |
| `development_policy_update` | `eight76 policy set` | `cli` | `destructive` |
| `development_reconcile` | `development.reconcile` | `workflow` | `write` |
| `development_reconciliation_candidates` | `development_reconciliation_candidate.list` | `read` | `read` |
| `discussion_get` | `discussion.get` | `read` | `read` |
| `discussion_posts_list` | `discussion_post.list` | `read` | `read` |
| `discussions_list` | `discussion.list` | `read` | `read` |
| `docs_annotate_error` | `docs.annotate_error` | `workflow` | `write` |
| `docs_check` | `docs.check` | `workflow` | `write` |
| `docs_collect_reference` | `docs.collect_reference` | `workflow` | `write` |
| `docs_gaps` | `docs_gap.list` | `read` | `read` |
| `docs_init` | `docs.init` | `workflow` | `write` |
| `docs_write` | `docs.write` | `workflow` | `write` |
| `escaped_defect_record` | `escaped_defect.create` | `write` | `write` |
| `execution_context` | `context.assignment` | `context` | `read` |
| `execution_create` | `execution.create` | `write` | `write` |
| `execution_items_list` | `execution_item.list` | `read` | `read` |
| `execution_report` | `execution_report.create` | `write` | `destructive` |
| `execution_report_get` | `execution_report.get` | `read` | `read` |
| `execution_report_promote` | `execution.report_promote` | `workflow` | `write` |
| `execution_report_submit` | `execution.report` | `workflow` | `write` |
| `execution_reports_list` | `execution_report.list` | `read` | `read` |
| `execution_review_submit` | `execution.review` | `workflow` | `write` |
| `execution_rollup_get` | `execution_rollup.get` | `read` | `read` |
| `execution_timeline_get` | `execution_timeline.get` | `read` | `read` |
| `execution_turns_list` | `execution_turn.list` | `read` | `read` |
| `execution_update` | `execution.update` | `write` | `destructive` |
| `finding_update` | `finding.update` | `write` | `destructive` |
| `fleet_status` | `eight76 fleet` | `cli` | `read` |
| `github_issue_get` | `github_issue.get` | `read` | `read` |
| `github_issue_link` | `github_issue.link` | `write` | `write` |
| `github_issue_preview` | `github_issue.preview` | `read` | `read` |
| `github_issue_publish` | `github_issue.publish` | `workflow` | `write` |
| `github_issue_refresh` | `github_issue.refresh` | `write` | `write` |
| `github_issue_unlink` | `github_issue.unlink` | `write` | `destructive` |
| `github_issue_update` | `github_issue.update` | `write` | `destructive` |
| `github_repositories_list` | `github_repository.list` | `read` | `read` |
| `goal_create` | `goal.create` | `write` | `write` |
| `goal_get` | `goal.get` | `read` | `read` |
| `goal_update` | `goal.update` | `write` | `write` |
| `goals_list` | `goal.list` | `read` | `read` |
| `guidance_get` | `guidance.get` | `read` | `read` |
| `guidance_resolve` | `context.guidance` | `context` | `read` |
| `initiative_create` | `initiative.create` | `write` | `write` |
| `initiative_get` | `initiative.get` | `read` | `read` |
| `initiative_project_attach` | `initiative.link` | `write` | `write` |
| `initiative_project_detach` | `initiative.unlink` | `write` | `destructive` |
| `initiative_update` | `initiative.update` | `write` | `write` |
| `initiative_update_create` | `initiative_update.create` | `write` | `write` |
| `initiatives_list` | `initiative.list` | `read` | `read` |
| `issue_brief` | `issue.get_brief` | `read` | `read` |
| `issue_comment` | `issue_comment.create` | `write` | `write` |
| `issue_comments` | `issue_comment.list` | `read` | `read` |
| `issue_create` | `issue.create` | `write` | `write` |
| `issue_delivery_projection` | `issue.get_delivery` | `read` | `read` |
| `issue_dependencies_list` | `issue_dependency.list` | `read` | `read` |
| `issue_dependency_create` | `issue_dependency.create` | `write` | `write` |
| `issue_dependency_delete` | `issue_dependency.delete` | `write` | `destructive` |
| `issue_development_link` | `issue_development_link.create` | `write` | `write` |
| `issue_development_links` | `issue_development_link.list` | `read` | `read` |
| `issue_events` | `issue.history` | `read` | `read` |
| `issue_get` | `issue.get` | `read` | `read` |
| `issue_mark_duplicate` | `issue.mark_duplicate` | `workflow` | `destructive` |
| `issue_plan_get` | `issue_plan.get` | `read` | `read` |
| `issue_plan_history` | `issue_plan.history` | `read` | `read` |
| `issue_plan_upsert` | `issue_plan.update` | `write` | `destructive` |
| `issue_relation_create` | `issue_relation.create` | `write` | `write` |
| `issue_relation_delete` | `issue_relation.delete` | `write` | `destructive` |
| `issue_update` | `issue.update` | `write` | `destructive` |
| `issues_list` | `issue.list` | `read` | `read` |
| `label_create` | `eight76 labels create` | `cli` | `write` |
| `labels_list` | `label.list` | `read` | `read` |
| `phase_docs_draft` | `docs.draft` | `workflow` | `read` |
| `phase_note_add` | `phase_note.create` | `write` | `write` |
| `phase_notes_list` | `phase_note.list` | `read` | `read` |
| `plan_artifact_create` | `plan_artifact.create` | `write` | `write` |
| `plan_artifact_get` | `plan_artifact.get` | `read` | `read` |
| `plan_artifact_publish` | `plan_artifact.publish` | `workflow` | `write` |
| `plan_artifact_resolve` | `plan_artifact.resolve` | `read` | `read` |
| `plan_artifact_upload` | `plan_artifact.upload` | `write` | `write` |
| `plan_coordinator_claim` | `plan.coordinator_claim` | `workflow` | `write` |
| `plan_create` | `plan.create` | `write` | `write` |
| `plan_document_get` | `plan_document.get` | `read` | `read` |
| `plan_documents_list` | `plan_document.list` | `read` | `read` |
| `plan_exhibit_describe` | `plan_exhibit.get` | `read` | `read` |
| `plan_export` | `plan.export` | `read` | `read` |
| `plan_feedback_list` | `plan_feedback.list` | `read` | `read` |
| `plan_get` | `plan.get` | `read` | `read` |
| `plan_history` | `plan.history` | `read` | `read` |
| `plan_import` | `plan.import` | `workflow` | `write` |
| `plan_links_update` | `plan.link` | `write` | `write` |
| `plan_phase_create` | `plan_phase.create` | `write` | `write` |
| `plan_phase_update` | `plan_phase.update` | `write` | `write` |
| `plan_phases_list` | `plan_phase.list` | `read` | `read` |
| `plan_supersede` | `plan.supersede` | `workflow` | `write` |
| `plan_update` | `plan.update` | `write` | `write` |
| `planning_capabilities_get` | `planning_capability.get` | `read` | `read` |
| `plans_list` | `plan.list` | `read` | `read` |
| `preferences_resolve` | `preference.get` | `read` | `read` |
| `project_create` | `eight76 projects create` | `cli` | `write` |
| `project_get` | `project.get` | `read` | `read` |
| `project_overview_get` | `context.project` | `context` | `read` |
| `project_resource_create` | `project_resource.create` | `write` | `write` |
| `project_resources_list` | `project_resource.list` | `read` | `read` |
| `project_update` | `project.update` | `write` | `destructive` |
| `project_update_create` | `project_update.create` | `write` | `write` |
| `project_update_draft_context` | `project_update.get_draft` | `read` | `read` |
| `project_update_list` | `project_update.list` | `read` | `read` |
| `projects_list` | `project.list` | `read` | `read` |
| `record_attachment_get` | `record_attachment.get` | `read` | `read` |
| `record_attachments_list` | `record_attachment.list` | `read` | `read` |
| `release_compare` | `release.compare` | `read` | `read` |
| `release_get` | `release.get` | `read` | `read` |
| `release_impact` | `release.assess_impact` | `write` | `write` |
| `release_notes_context` | `release_notes.get` | `read` | `read` |
| `release_notes_update` | `release_notes.update` | `write` | `destructive` |
| `release_prepare` | `release.prepare` | `workflow` | `write` |
| `release_status` | `release.get_status` | `read` | `read` |
| `release_units_list` | `release_unit.list` | `read` | `read` |
| `release_update` | `release.update` | `write` | `destructive` |
| `report_budget_variance` | `report.get_budget_variance` | `read` | `read` |
| `report_delivery` | `report.get_delivery` | `read` | `read` |
| `report_health` | `report.get_health` | `read` | `read` |
| `report_shipped` | `report.get_shipped` | `read` | `read` |
| `report_time` | `report.get_time` | `read` | `read` |
| `report_work` | `report.get_work` | `read` | `read` |
| `report_workload` | `report.get_workload` | `read` | `read` |
| `repositories_create` | `eight76 repos add` | `cli` | `write` |
| `repositories_get` | `repository.get` | `read` | `read` |
| `repositories_list` | `repository.list` | `read` | `read` |
| `repositories_update` | `eight76 repos set` | `cli` | `destructive` |
| `review_findings_list` | `review_finding.list` | `read` | `read` |
| `review_machine_scan` | `review.machine_scan` | `workflow` | `write` |
| `review_patterns` | `review_pattern.list` | `read` | `read` |
| `review_quality` | `review_quality.get` | `read` | `read` |
| `review_unreviewed` | `review_unreviewed.list` | `read` | `read` |
| `run_context` | `context.run` | `context` | `read` |
| `run_handoff` | `context.handoff` | `context` | `read` |
| `run_steps_create` | `run_step.create` | `write` | `write` |
| `run_steps_delete` | `run_step.delete` | `write` | `destructive` |
| `run_steps_get` | `run_step.get` | `read` | `read` |
| `run_steps_list` | `run_step.list` | `read` | `read` |
| `run_steps_update` | `run_step.update` | `write` | `destructive` |
| `run_tasks_create` | `run_task.create` | `write` | `write` |
| `run_tasks_list` | `run_task.list` | `read` | `read` |
| `run_workflow_apply` | `run.workflow_apply` | `workflow` | `write` |
| `runs_complete` | `run.complete` | `workflow` | `destructive` |
| `runs_create` | `run.create` | `write` | `write` |
| `runs_get` | `run.get` | `read` | `read` |
| `runs_list` | `run.list` | `read` | `read` |
| `runs_update` | `run.update` | `write` | `destructive` |
| `runtime_capabilities_get` | `eight76 doctor` | `cli` | `read` |
| `session_end` | `session.end` | `session` | `write` |
| `session_start` | `session.start` | `session` | `write` |
| `session_update` | `session.update` | `session` | `write` |
| `sessions_list` | `session.list` | `read` | `read` |
| `software_context` | `context.docs` | `context` | `read` |
| `software_entities_list` | `software_entity.list` | `read` | `read` |
| `software_entity_get` | `software_entity.get` | `read` | `read` |
| `software_entity_upsert` | `software_entity.update` | `write` | `write` |
| `software_structural_seed` | `software.structural_seed` | `workflow` | `write` |
| `task_lists_list` | `task_list.list` | `read` | `read` |
| `template_get` | `template.get` | `read` | `read` |
| `templates_list` | `template.list` | `read` | `read` |
| `time_entries_list` | `time_entry.list` | `read` | `read` |
| `time_entry_create` | `time_entry.create` | `write` | `write` |
| `time_summary` | `time_summary.get` | `read` | `read` |
| `usage_summary` | `eight76 usage` | `cli` | `read` |
| `verification_create` | `verification.create` | `write` | `write` |
| `verification_update` | `verification.update` | `write` | `destructive` |
| `work_context_get` | `context.handoff` | `context` | `read` |
| `work_item_types_list` | `work_item_type.list` | `read` | `read` |
| `workflow_states_list` | `workflow_state.list` | `read` | `read` |
| `workspace_get` | `workspace.get` | `read` | `read` |

## Operator commands

A row with route `cli` is not an agent tool. `projects_read`, `projects_write`, and `projects_describe` refuse it. The refusal names the command in the Operation or command column. A person runs that command.

| Legacy tool | Command |
| --- | --- |
| `agent_routing_config` | `eight76 routing set` |
| `agent_routing_get` | `eight76 routing show` |
| `ai_catalog_attribution_resolve` | `eight76 catalog attribution` |
| `ai_catalog_harness_get` | `eight76 catalog harness` |
| `ai_catalog_harnesses_list` | `eight76 catalog harnesses` |
| `ai_catalog_model_get` | `eight76 catalog model` |
| `ai_catalog_models_list` | `eight76 catalog models` |
| `ai_catalog_runtime_options_get` | `eight76 catalog runtime-options` |
| `deployment_rollback` | `eight76 deploy rollback` |
| `development_policy_get` | `eight76 policy show` |
| `development_policy_update` | `eight76 policy set` |
| `fleet_status` | `eight76 fleet` |
| `label_create` | `eight76 labels create` |
| `project_create` | `eight76 projects create` |
| `repositories_create` | `eight76 repos add` |
| `repositories_update` | `eight76 repos set` |
| `runtime_capabilities_get` | `eight76 doctor` |
| `usage_summary` | `eight76 usage` |

The command string is what `registry.dispatch` prints after `A person can run:` (`mcp/src/operations/registry.test.ts`). The catalog stores the same string on `cli`.

## See also

- [How operations work](operations.md)
- [Errors](errors.md)
- [Overview](overview.md)
