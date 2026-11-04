-- Local relationships preserve history with SET NULL, except project scope:
-- a scoped session cannot silently become project-neutral after deletion.
ALTER TABLE projects_harness_sessions ADD CONSTRAINT projects_harness_sessions_project_id_fkey FOREIGN KEY (project_id) REFERENCES projects_projects(id) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE projects_harness_sessions ADD CONSTRAINT projects_harness_sessions_repository_id_fkey FOREIGN KEY (repository_id) REFERENCES projects_repositories(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE projects_harness_sessions ADD CONSTRAINT projects_harness_sessions_parent_session_id_fkey FOREIGN KEY (parent_session_id) REFERENCES projects_harness_sessions(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE projects_implementation_tasks ADD CONSTRAINT projects_implementation_tasks_plan_page_id_fkey FOREIGN KEY (plan_page_id) REFERENCES projects_wiki_pages(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE projects_implementation_tasks ADD CONSTRAINT projects_implementation_tasks_created_by_execution_id_fkey FOREIGN KEY (created_by_execution_id) REFERENCES projects_agent_executions(id) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE projects_implementation_tasks ADD CONSTRAINT projects_implementation_tasks_assigned_execution_id_fkey FOREIGN KEY (assigned_execution_id) REFERENCES projects_agent_executions(id) ON DELETE SET NULL ON UPDATE CASCADE;
