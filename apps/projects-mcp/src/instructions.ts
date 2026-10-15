/** Generated from .agents/rules/876-projects-mcp.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `## Mandatory 876 Projects tracking and runtime observation

Every actual root and worker execution must register its own identity in Projects.
Projects records semantic work; the supported runtime adapter observes presence
out of band. Healthy observer-owned sessions require zero model heartbeat/lease
calls. Never fabricate presence or borrow an unrelated process or execution.

Read this complete guide before repository work and resume/takeover. Preserve
the user's planning, model, reasoning, execution and delegation preferences.
Implementation: development_work_prepare → development_session_start → Run →
execution queued/running → run_tasks_sync → run_tasks_list. Reuse assignments.
Maintain native todos when exposed; otherwise disclose and use Projects tasks.
Sync before edits and meaningful transitions; Plans/Steps do not replace todos.

Do not create heartbeat/lease traffic, poll Live, or add tracking mechanics to
semantic todos. Read execution_runtime_state_get only for an explicit presence
assertion, a deterministic degraded-telemetry warning, or assigned observability
work. Runtime telemetry cannot prove tests, review, acceptance or Run completion.
Load \`876-projects-legacy-presence.md\` only when runtime state explicitly selects
legacy fallback. Missing runtime state is unknown, never authority for a lease loop.
`
