/** Generated from .agents/rules/876-projects-mcp.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `## Mandatory 876 Projects tracking and runtime observation

Every actual root and worker execution must register its own identity in Projects.
Projects records semantic work; the supported runtime adapter observes presence
out of band. Healthy observer-owned sessions require zero model heartbeat/lease
calls. Never fabricate presence or borrow an unrelated process or execution.

Read this complete guide before repository work and resume/takeover. Preserve
the user's planning, model, reasoning, execution and delegation preferences.
Implementation: development_work_prepare → development_session_start → Run →
execution queued/running. Reuse assignments. Maintain semantic native todos for
substantive work with multiple meaningful steps. Supported mirrors own Projects
sync; otherwise disclose and use Projects Tasks, syncing and reading back stable
IDs at meaningful transitions. Trivial one-step work needs one Task or none;
questions need none. Tracking-only setup creates no Live work session.

Do not create heartbeat/lease traffic, poll Live, or add tracking mechanics to
semantic todos. Read execution_runtime_state_get only for an explicit presence
assertion, a deterministic degraded-telemetry warning, or assigned observability
work. Runtime telemetry cannot prove tests, review, acceptance or Run completion.
Load \`876-projects-legacy-presence.md\` only when runtime state explicitly selects
legacy fallback. Missing runtime state is unknown, never authority for a lease loop.
`
