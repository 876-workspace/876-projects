# 876 Projects MCP

This repository uses 876 Projects as its source of truth for planning and
implementation tracking. Install the canonical portable rule into the agent
instructions for your harness:

`https://github.com/876-workspace/876/blob/main/docs/projects/agent-rules/876-projects-mcp.md`

Keep the source path above as the only normative copy. Do not paraphrase it
into a second, drifting rule. The key distinction is: a Project Phase is an
outcome-oriented planning stage; a Cycle is a time box; an Issue is schedulable
work; a Run is one Issue implementation attempt; and an Implementation Step is
a run-local execution stage, never a Project Phase.

Before any Issue, session, Run, or Phase setup, classify the work shape —
exploration, bug, single-change, feature, or initiative — after resolving
Project context. The taxonomy, examples, and fixture table live in
`docs/projects/mcp-agent-guide.md`.

For authorized implementation, use `development_work_prepare` when available
to resolve configured type roles and bounded-search/reuse same-Project work.
Mark exactly one concrete Issue for implementation, then map the returned
`intent` to `workIntent` and pass `trackingWarnings` to
`development_session_start`. This tool never creates a Run; Projects tracking
outages remain non-blocking.

## Harness integration

- **Codex**: add the canonical rule to the repository `AGENTS.md` or to the
  Codex instruction file configured for this repository. Keep repository-wide
  instructions in `AGENTS.md`.
- **Claude Code**: add a short `CLAUDE.md` pointer to the canonical rule or
  include it as a Claude rule. Avoid copying a separate normative version.
- **Cursor**: add a pointer in `.cursor/rules/` with repository-wide
  application, or use `AGENTS.md` when the installed Cursor version consumes
  it.
- **GitHub Copilot**: add a pointer or short summary to
  `.github/copilot-instructions.md`; use the canonical rule for full semantics.

The repository may keep harness-specific discovery pointers, but changes to
876 Projects semantics belong in the canonical file. Where a harness cannot
load the canonical file directly, copy its current contents and review for
drift when the source changes.

## Interpret requests into visible work

Before editing, translate the request into the existing work model with bounded
lookups. Resolve the owning Project from known context or one focused search,
then classify the work shape — exploration, bug, single-change, feature, or
initiative — and resolve configured types before selecting an Issue or
starting a session or Run (taxonomy, examples, and fixture table:
`docs/projects/mcp-agent-guide.md`). Then search `issues_list` with `project`,
`q`, and a small `limit`. Reuse matches and retain IDs for the session. Create
only missing deliverables; do not repeatedly load all Projects or Issue bodies.

A substantial feature/improvement spanning independently deliverable changes
warrants one outcome-oriented Project Phase: describe what becomes possible and
its exit criteria, search `phases_list` once, then reuse or `phase_create`. Assign
contributing Issues with `milestoneId`. An Epic groups Issue hierarchy and can
coexist with that Phase. Split Issues by independently verifiable outcomes, not
files or tool calls. Create sub-issues for genuinely subordinate work and
normalized dependencies for actual blockers. Create a Cycle only when the user
or existing schedule supplies a real time box. Loose ideas stay Captures/Plans.
No extra approval is needed to structure work already authorized by the user.

Before implementation, create/resume the Issue Run and transition it through
`planning` → `ready` → `implementing`; register the execution and explicitly
transition `queued` → `running` with its actual start time. Attach the harness
session and current Step. A proposed Run and queued execution do not represent
active work. Record all genuinely active workers; planned Issues need no fake
executions. Verify one bounded active-work read after registration so the real
Project/Phase/Issue/Run lineage is visible in Builder.

Presence is fresh harness/execution evidence. Harness adapters refresh it outside
the model turn while work is active and stop on exit/completion. Tracking writes
refresh the linked session; neither an open Run nor an idle MCP server proves
that work is happening. Do not send model heartbeat spam or extend presence to
hide stale agents. On handoff/end, submit a Report and transition the execution
truthfully. Tracking outages never gate normal coding; continue and reconcile.

Planning presentation follows explicit user instructions, repository/harness/
organization rules, project conventions, linked Plans/docs, optional Projects
presentation guidance, then fallback defaults. `planning_capabilities_get`
reports implemented capabilities without prescribing how an agent should plan.
