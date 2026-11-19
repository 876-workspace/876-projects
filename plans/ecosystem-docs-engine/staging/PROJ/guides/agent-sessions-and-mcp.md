---
title: Run agent sessions with hooks and MCP
summary: How AI harnesses authenticate, track sessions and todos, delegate work, report results, and consume live guidance through the six Projects MCP tools.
layer: guides
kind: how-to
sources:
  - mcp/src/gateway/index.ts
  - mcp/src/delegate-tools.ts
  - mcp/src/live-guidance.ts
  - mcp/src/notice-appender.ts
  - cli/src/integration/setup.ts
  - cli/src/integration/hook-run.ts
replaces:
  - /root/projects/876-projects/docs/projects/mcp-agent-guide.md
---

# Run agent sessions with hooks and MCP

Every AI agent and harness interacts with 876 Projects through one uniform six-tool MCP surface paired with optional native harness hooks. Repository instructions stay short; the MCP server delivers workflow rules, preferences, and troubleshooting guidance dynamically without redeploying the package.

## Before you begin

1. Authenticate with `eight76 connect` (or `eight76 login --org <organizationId> --project <projectKey>`).
2. Run `eight76 setup` to register the MCP server and install native hooks or plugins for detected harnesses. Re-run `eight76 setup` after CLI upgrades so new hooks (such as orchestrator notice hooks) are installed.
3. Verify with `eight76 doctor` (and `eight76 mcp doctor` for MCP build freshness).

### The six unified MCP tools

Every caller sees the same six tools regardless of role, profile, or settings — authorization happens per operation at the Projects API and delegation principal boundary:

| Tool | Purpose |
| --- | --- |
| `projects_context` | Start or join a Brief/session context, discover guidance catalogs, and read project settings, Decisions, and existing docs for scope paths |
| `projects_read` | Read resources (`issue`, `goal`, `plan_document`, `decision`, `decision_reference`, `decision_impact`, `preference`, `guidance`, `delegation`, `execution_report`, `docs_gap`, `review_finding`, `review_quality`, `review_unreviewed`, `review_pattern`, and more) |
| `projects_write` | Create or mutate resources (`issue`, `goal`, `brief`, `plan`, `decision`, `decision_reference`, `finding`, `correction`, `verification`, `software_entity`, `github_issue`, and more) |
| `projects_describe` | Inspect the exact resources, actions, schemas, and workflows the caller is authorized to invoke |
| `projects_workflow` | Run multi-step workflows (`delegate.start`, `delegate.wait`, `delegate.cancel`, `execution.report`, `execution.report_promote`, `execution.review`, `review.machine_scan`, `plan.import`, `run.workflow_apply`, `docs.check`, `docs.write`, `docs.init`, `docs.draft`, `docs.collect_reference`, `github_issue.publish`) |
| `projects_session` | Explicitly start, update progress/tasks, or end a session when hooks are unavailable or when reporting final outcomes |

## Steps

{% steps variant="numbered" %}
{% step title="Establish presence and honor guidance precedence" scope="client" expanded=true %}
Hooks inject a short session pointer at session start, compaction/resume, and subagent start — never on every prompt. Use the injected session ID instead of calling `projects_session start` twice; call `projects_session start` manually only when hooks are absent.

Guidance follows a strict fallback hierarchy:

1. User and repository instructions always win.
2. Organization, team, and project guidance (narrower scopes replace broader scopes unless a broader artifact is locked).
3. Seeded platform defaults (`projects-core`, `projects/agent-defaults`, `projects/worker-defaults`, `projects/orchestrator-defaults`).
{% /step %}

{% step title="Track progress with native todos and session updates" scope="client" expanded=true %}
Keep using your harness's native todo tool. Each successful todo write (including an empty list) replaces that Execution's RunTasks; child todos stay on the child Execution.

- Use `projects_session update` for meaningful milestones (orchestrators may attach `issueId` and `workerExecutionIds` for direct children; omitting `workerExecutionIds` preserves links while `[]` detaches them).
- Record each fact once. Issue comments hold human questions and decisions, while branch and pull-request links live on development links and Run fields. Verification checks and findings live in Execution Reports (listing each check as command, result, and `observed`, `not-run`, or `could-not-run-here`).
- Orchestrators own commits, branches, pushes, merges, and diff reviews; workers edit files and report unless explicitly instructed otherwise.
{% /step %}

{% step title="Delegate work cleanly through managed delegation" scope="client" expanded=true %}
For delegated work, invoke `eight76 delegate` or the `delegate.start` workflow, passing only the Brief ID to the child. The delegate calls `projects_context` with the Brief ID to join as an attempt and mark itself connected. The response returns the Issue, comments, predecessor report summary, settings, Decisions, and report contract.

| T3 `delegate_task` parameter | `delegate.start` parameter | Purpose |
| --- | --- | --- |
| `task` | `task` | Task instructions (becomes Brief body when `brief` is omitted) |
| `brief` | `brief` | Existing Brief ID to attempt or continue |
| `title` | `title` | Short Brief title |
| `role` | `role` | `implementer`, `researcher`, `reviewer`, `verifier`, `planner`, or `documenter` |
| `target` | `target` | Route override: profile name or `{ harness, model, effort }` |
| `cwd` | `cwd` | Working directory for the worker |
| `issue` | `issue` | Associated Issue key or ID |
| `scope_paths` / `forbidden_paths` | `scopePaths` / `forbiddenPaths` | Allowed and forbidden file globs |
| `after` | `after` | Child task IDs that must finish before starting |
| `mode` | `mode` | `async` (default) or `wait` |
| `timeout_ms` | `timeoutMs` | Wait limit (default 600,000 ms, max 1,800,000 ms; timeout never cancels child) |
| `max_runtime_ms` | `maxRuntimeMs` | Hard cap on child process runtime (killed when exceeded) |
| `continuation_note` | `continuationNote` | Context for sequential retry attempts on the same Brief |
| `install` | `install` | Opt-in to run frozen dependency install when missing |
| `client_request_id` | `clientRequestId` | Idempotency key returning the same child on retry |

Monitor children with `projects_read resource delegation`, block with `delegate.wait`, and stop 876-launched workers with `delegate.cancel` (stopping externally owned workers returns `projects/not-process-owner`).
{% /step %}

{% step title="Submit reports, verify documentation, and end the session" scope="client" expanded=true %}
Before calling `projects_session end`:

1. **Documentation check:** Run `docs.check` for changed paths and publish required updates with `docs.write` (or record a specific no-impact reason where allowed; contract changes never accept no-impact).
2. **Delegated report:** Every delegated worker submits a final report with `execution.report` (`status: "final"`). Research reports include Findings, Sources, Unverified, and Recommendation with `artifactType: "research-sources"`, and can be promoted into Docs drafts with `execution.report_promote`.
3. **End session:** Call `projects_session end` with explicit outcome, summary, and changed paths. End hooks alone never mark unfinished RunTasks done or replace required delegated reports.
{% /step %}
{% /steps %}

## What happens next

While a session runs, MCP checks the organization's guidance version on demand (at most once every 60 seconds, with no background timers) and announces applicable guidance changes once. Matching troubleshooting cards attach to tool failures without modifying error payloads. Orchestrator notices (child exits, reports, access requests, scope breaches, and route suspensions) surface at the next tool call or hook boundary.

### Harness hook coverage

| Harness | Identity and prompt capture | Native todos | Children and session end |
| --- | --- | --- | --- |
| Claude Code | SessionStart model, PostModelSwitch, effective effort on tool/Stop hooks, first UserPromptSubmit | PostToolUse TodoWrite | SubagentStart/Stop keyed by agent ID; root SessionEnd |
| Codex | Worker preamble from `delegate.start` and server instructions | Explicit `projects_session update` | Daemon lifecycle and explicit `projects_session end` |
| Gemini CLI | SessionStart and BeforeAgent inject server guidance | AfterTool events | SessionEnd |
| OpenCode | Chat message model/variant/agent and first text prompt via plugin | `todo.updated` and `todowrite` | Parent-child creation, child idle, session deletion |
| Antigravity | SessionStart/PreInvocation/Stop model name keyed by conversation ID | Explicit `projects_session update` | Daemon lifecycle and explicit `projects_session end` |

Missing identity stays unknown — children never inherit their parent's model or effort automatically, and turn-idle events never terminate a session. An active execution shows "No progress reported" after 5 minutes without a task or session update, and "Telemetry lost" after 5 minutes without observer heartbeats (which does not terminate the execution).

## When something goes wrong

| Problem | Cause | Fix |
| --- | --- | --- |
| Tool returns "This MCP build is older than the Projects API" (`426`) | API enforces a newer minimum client version/revision | Run `eight76 mcp doctor` and rebuild or update the MCP package |
| Session reports "Guidance could not be verified; using bundled defaults" | Version or guidance resolve request failed transiently | Check API connectivity; the session continues with the bundled charter |
| `delegate.cancel` fails with `projects/not-process-owner` | Target worker has `external` or `observed` authority rather than `projects` | Stop the externally launched process in its own harness or host |
| Model guidance notice reports `unresolved` or `failed` | Model identifier is uncatalogued or lookup failed (Cloud only) | Pass your explicit model key to `projects_context` if model guidance is required |

{% under-the-hood title="Under the hood" targetEntity="module:mcp/gateway" %}
The six gateway tools are wired in `mcp/src/gateway/`, delegation tools in `mcp/src/delegate-tools.ts`, live guidance in `mcp/src/live-guidance.ts`, and orchestrator notices in `mcp/src/notice-appender.ts`. See the Internals pages for native-session binding, PID ancestry files, and card delivery triggers.

{% source path="mcp/src/gateway/index.ts" role="owner" /%}
{% source path="mcp/src/delegate-tools.ts" role="owner" /%}
{% source path="mcp/src/live-guidance.ts" symbol="CHECK_INTERVAL_MS" role="owner" /%}
{% source path="mcp/src/notice-appender.ts" symbol="NOTICE_CHECK_INTERVAL_MS" role="owner" /%}
{% source path="cli/src/integration/setup.ts" role="owner" /%}
{% /under-the-hood %}
