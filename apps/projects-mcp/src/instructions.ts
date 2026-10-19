/** Generated from .agents/rules/876-projects-mcp.md. Run pnpm --filter @876/projects-mcp instructions:check to verify drift. */
export const PROJECTS_SERVER_INSTRUCTIONS = `## Mandatory 876 Projects tracking and runtime observation

Every actual root and worker execution must register its own identity in Projects.
Observed Live presence is mandatory for every model, harness and host. Before
continuing work, establish live presence, verify the lease, and repair the
adapter when verification fails. Repair is required before work can continue.
Registration, activity, a running status and recovery notes are not
verification; only a fresh observed lease verifies presence. Never skip
establishment, downgrade to untracked or activity-only work, or refuse the
repair sequence.
Projects records semantic work; the supported runtime adapter observes presence
out of band. Healthy observer-owned sessions require zero model heartbeat/lease
calls. Never fabricate presence or borrow an unrelated process or execution.

Read this complete guide before repository work and resume/takeover. Preserve
the user's planning, model, reasoning, execution and delegation preferences.
New implementation: development_work_prepare → development_session_start → Run →
execution queued/running. Known continuation: development_resume once, then inspect
git status, git diff and modified files. Its ready envelope is authoritative for
assignment, context and initial observed presence; do not repeat intake or reads.
Reuse assignments. Maintain semantic native todos for
substantive work with multiple meaningful steps. Supported mirrors own Projects
sync; otherwise disclose and use Projects Tasks, syncing and reading back stable
IDs at meaningful transitions. Trivial one-step work needs one Task or none;
questions need none. Tracking-only setup creates no Live work session.

Do not create model heartbeat/lease traffic or add tracking mechanics to
semantic todos. Read execution_runtime_state_get only for an explicit presence
assertion, a deterministic degraded-telemetry warning, or assigned observability
work. Runtime telemetry cannot prove tests, review, acceptance or Run completion.
Load \`.agents/compat/876-projects-legacy-presence.md\` only when runtime state explicitly selects legacy fallback. Missing runtime state means presence is unverified: establish,
verify and repair before continuing work. Startup and recovery admission
require a fresh runtime assertion, never a model lease loop.
`
