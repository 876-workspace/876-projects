# `@876/projects-mcp`

### Runtime Guidance

`execution_runtime_guidance` reads typed assignment, identity, exact native lease,
Task counts, Run/Step, verification, development evidence and obligations.
It never updates work or renews leases. Attributed tool results carry a compact
invariant plus state-aware attention, including ordinary reads.

Build this package and add the guidance commands from `templates/hooks`
alongside capture. Set the actual `PROJECTS_EXECUTION_ID` and
`PROJECTS_EXTERNAL_SESSION_ID` on the owning harness host, plus normal scoped
Projects configuration. Bind children independently. `PROJECTS_GUIDANCE_MODE=shadow`
computes without hook injection; `canary` injects for selected internal hosts.
The private hook cache uses `~/.876/runtime/guidance` with 8s healthy/2s attention
TTLs; recovery and stop refresh. Projects tool boundaries invalidate cached state.
Failed guidance preserves successful tool results.

Compact hooks prepare state; SessionStart(compact) or the next tool hook delivers
recovery context. Codex stop audits use system messages; Claude stop audits use
additional context with loop protection. Neither completes a Run. Muse retains
MCP reminders and native presence without claimed lifecycle parity.

OpenCode can install `dist/opencode-guidance-plugin.js` separately from the
presence/task plugins with `PROJECTS_RUNTIME_GUIDANCE_OPENCODE=1`. It uses only
public tool.execute.after and session.compacted events. Startup/compact recovery
arrives at the next tool output; unsupported stop/start context hooks are not
invented. See [the architecture guide](../../docs/architecture/projects-guidance.md).

Model Context Protocol (MCP) server providing stdio tool interfaces for the 876 Projects workspace.

For AI agent protocols, reading/writing guidelines, and system prompt snippets, see [MCP Agent Guide](../../docs/projects/mcp-agent-guide.md).

## Agent sessions and profiles

With `PROJECTS_MCP_PROFILE` unset, `agent` exposes 13 tools: four session tools,
`docs_check`/`docs_write`, issue basics, and `goal_get`/`goals_list`. Start work with
`session_start`, keep native todos and session plan progress current, and finish
with `session_end`. Pre-create workers with `parent` and paste their `workerBrief`
into their prompts. The `worker` profile exposes `session_update`, `session_end`,
`sessions_list`, and `docs_check`; it lists only the worker’s bound subtree.
`full` exposes legacy tools as well. `orchestrator`, `minimal`, and `reader`
remain available for existing integrations.

The server supplies the active profile’s instructions. Identical guidance is
available through `876://rules/orchestrator` and `876://rules/worker` resources.
The remaining legacy workflow reference applies when selecting `full`.

## Scripts

| Script           | Command                                                             | Purpose                                                                                        |
| ---------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `build`          | `pnpm --filter @876/projects-mcp build`                             | Compile TypeScript bundle to `dist/index.js` via `tsup`.                                       |
| `test`           | `pnpm --filter @876/projects-mcp test`                              | Run unit and handler tests via Vitest.                                                         |
| `typecheck`      | `pnpm --filter @876/projects-mcp typecheck`                         | Run type checking via `tsc --noEmit`.                                                          |
| `lint`           | `pnpm --filter @876/projects-mcp lint`                              | Run ESLint on `src/`.                                                                          |
| `dev`            | `pnpm --filter @876/projects-mcp dev`                               | Run server with `tsx` under the `react-server` condition.                                      |
| `start`          | `pnpm --filter @876/projects-mcp start`                             | Run compiled bundle with Node under the `react-server` condition.                              |
| `mcp`            | `pnpm --filter @876/projects-mcp mcp`                               | Rebuild, then serve the compiled bundle: the MCP client entry.                                 |
| `doctor`         | `pnpm --filter @876/projects-mcp doctor`                            | Non-secret diagnostics: config, presence-identity viability, plus remote reachability.         |
| `tracking:defer` | `pnpm --filter @876/projects-mcp tracking:defer -- --summary "..."` | Write a gitignored `.876/pending-tracking/` note when Projects is unreachable. No network use. |

## Environment

Set these variables in `apps/projects-mcp/.env` or in the MCP client definition:

| Variable                   | Required | Purpose                                                                                                                       |
| -------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `PROJECTS_API_URL`         | No       | HTTP origin of the `@876/projects-api` service. Defaults to production (`https://876-projects-api.vercel.app`).               |
| `API_876_SECRET_KEY`       | Yes      | Service key used to mint the Projects and Time audience tokens.                                                               |
| `API_URL`                  | Yes      | Core API origin used to exchange service keys for audience tokens.                                                            |
| `PROJECTS_ORGANIZATION_ID` | Yes      | Organization ID (`org_...`) scoping all operations.                                                                           |
| `PROJECTS_DEFAULT_USER_ID` | No       | Fallback user ID (`usr_...`) for issue, comment, and time entry creation.                                                     |
| `PROJECTS_SCOPES`          | No       | Comma-separated scopes (e.g. `projects:read,projects:write`). Writes require `projects:write`; omit for full operator access. |

Startup fails with exit code 1 if any required variable is missing. The target organization must already have a provisioned tenant (`POST /v1/tenants/ensure`).

## Out-of-band transcript and trace capture

Capture is a separate executable. It reads hook JSON from stdin, reads any
transcript file directly from the harness runtime, redacts locally, and uploads
through Projects and Storage. The transcript body is never printed or sent
through a model-facing MCP tool. Customer projects remain disabled until their
Project development policy explicitly enables capture.

Build the package before enabling hooks. The hook examples invoke the checked-in
package through `pnpm`, so a separate global CLI installation is not needed:

```bash
pnpm --filter @876/projects-mcp build
```

These examples run from the 876 workspace and require `pnpm` and `node` on the
harness process `PATH`. They use the harness's inherited environment rather than
loading workspace credentials, so delegated hooks retain their scoped authority.
For an external repository, install the CLI and replace each workspace command
with the corresponding installed executable.

Set these variables in the harness process environment, not in hook output or
repository settings:

| Variable                     | Required | Purpose                                                                                                        |
| ---------------------------- | -------- | -------------------------------------------------------------------------------------------------------------- |
| `PROJECTS_CAPTURE_TOKEN`     | Yes      | Dedicated platform-bound service key granted only `projects.capture.write`. Do not reuse `API_876_SECRET_KEY`. |
| `API_URL`                    | Yes      | Core token-exchange API origin.                                                                                |
| `PROJECTS_API_URL`           | No       | Projects API origin; defaults to production.                                                                   |
| `PROJECTS_ORGANIZATION_ID`   | Yes      | Organization that owns the Project.                                                                            |
| `PROJECTS_PROJECT_ID`        | Yes      | Project whose capture policy governs this harness session.                                                     |
| `PROJECTS_RUN_ID`            | No       | Active Run, when known.                                                                                        |
| `PROJECTS_EXECUTION_ID`      | No       | Active Execution, when known.                                                                                  |
| `PROJECTS_DEFAULT_USER_ID`   | No       | User recorded on a newly registered HarnessSession.                                                            |
| `PROJECTS_HARNESS_VERSION`   | No       | Harness version stored with the session metadata.                                                              |
| `PROJECTS_CAPTURE_STATE_DIR` | No       | Writable state directory; defaults to `~/.876/runtime/capture`.                                                |

The scope permits capture-session registration, policy lookup, and artifact
capture/finalization. It does not grant Issue edits. Storage upload is mediated
by Projects using a short-lived signed upload target.

Copy the matching example from [`templates/hooks`](./templates/hooks) into the
harness's hook configuration, merging it with existing settings. The examples
run the package's built CLI and only enable local capture work; the Project
policy remains authoritative:

- Claude Code: `templates/hooks/claude-code/settings.example.json`
- Codex: `templates/hooks/codex/hooks.example.json`
- Cursor: `templates/hooks/cursor/hooks.example.json`

The executable supports:

```text
876-projects-capture hook <claude-code|codex-cli|cursor>
876-projects-capture flush
876-projects-capture recover
```

`hook` consumes one native lifecycle JSON object from stdin. `flush` retries
unfinished sessions in local state; `recover` also retries sessions marked
ended. Both commands print aggregate counts only. Hook output contains no
transcript text. Errors go to stderr as a safe operation code and never fail
the coding session.

### Keep root and delegated work visible while it runs

Register the root session with its canonical `prj_...` Project ID and real
`externalSessionId`, then register a running root execution. Execution updates
automatically attach a native companion for local Codex and Muse sessions when
the MCP server is descended from that harness and the matching session log is
available. The companion reads only lifecycle fields and observes the owning
host. It renews during observed native work, including long checks and tools.
While awaiting input, renewal pauses and the lease expires without completing
the Run. Actual native work resumes renewal. The companion exits when both the
Run and root Execution are terminal, the native session ends, or the host exits.
For a root, complete
the Run while its finalizer Execution remains running, then finish that
Execution; this stops presence after Run completion. An idle MCP connection does
not grant presence. Check `delivery_live_scopes_list`: only an observed lease
proves Live; registration without an adapter remains Recent.

For an already running native session whose MCP server is hosted separately,
run the companion on the harness host with the actual owning host PID:

```sh
876-projects-presence --native-session codex /path/to/rollout.jsonl <host-pid>
876-projects-presence --native-session muse /path/to/session.jsonl <host-pid>
```

Set `PROJECTS_EXTERNAL_SESSION_ID`, `PROJECTS_HARNESS_SESSION_ID`,
`PROJECTS_EXECUTION_ID`, `PROJECTS_RUN_ID`, and `PROJECTS_PROJECT_ID` to the
actual registered lineage. The native log identity must match the registered
session. The PID must belong to that session's harness; never supply an idle
MCP server, unrelated process, or artificial holder. Codex/Muse logs are read
locally; prompts and tool payloads are never uploaded by this companion.
Muse observation accepts bare lifecycle records and retained-frame transactions
whose `children[].record_json` contain serialized lifecycle records. Malformed
transactions fail observation; they never partially activate a lease. The
regression fixture is synthetic and contains lifecycle metadata only.
Automatic discovery checks the registration day's native log directory; resumed
sessions stored on earlier dates use the explicit path command above.

All AI harnesses share the intake and cleanup contract in
[agent instruction source](../../packages/projects/src/guidance/agent-instructions.ts).
For interactive/IDE/remote roots without a supported native adapter or an
actual command to wrap, the documented session-bounded fallback requires
runtime-guaranteed session cleanup and explicit termination at task end.
Disclose which adapter was used and verify the execution's observed state;
registration alone never proves Live.

Wrap a real child process with the package `presence` command to register and
observe that process while it runs:

```sh
pnpm --filter @876/projects-mcp presence -- cline -c /path/to/repository -m <model> --thinking xhigh "<task>"
pnpm --filter @876/projects-mcp presence -- opencode run -m <model> --variant max --auto "<task>"
```

The wrapper needs the standard Projects operator configuration above plus
`PROJECTS_RUN_ID` and `PROJECTS_HARNESS_KEY`, with no pre-existing session or
execution IDs. It registers the actual process before launch and verifies its
session, execution, Run and Project before refreshing every 25 seconds.
A managed command runs only while admission holds: verified lineage (or a fresh
wrapper-owned registration) plus a live observed lease. Without admission the
wrapper denies the spawn with exit code 75, records the diagnostic, and prints
the exact `PRESENCE REPAIR REQUIRED` directive; the AI session itself continues
and retries after repairing. Only exact control-plane argv (`876 mcp
discover|doctor|sync`, `876 mcp ensure <harness>`, `876-projects-doctor`) runs
unadmitted so repair stays possible. The wrapper forwards signals and stops
refreshing when the child exits. Clean exit finishes its own execution; it never
completes the Run. Supplied pre-existing lineage is neither refreshed nor
finished: existing interactive work uses the native companion.
Lease refusals are recorded in session
metadata (`presenceFailure`) and are readable with `harness_sessions_get`.
A live lease cannot be replaced by a second adapter. Track each worker with
its own session and execution. Every claim and renewal also appends a
non-content timing record (lineage, latency, outcome — never the lease token)
to `~/.876/runtime/presence-baseline.jsonl`, overridable via
`PROJECTS_PRESENCE_BASELINE_PATH`, so Live thresholds are tuned from measured
adapter timing.

Renewal keeps the current capability across transient network/service failures
and retries after five seconds; successful renewals return to the normal
25-second interval. Confirmed authorization, execution, or capability rejection
stops that lease and returns control to native recovery. Requests remain
serialized, and native idle, host exit, abort, and finalization stop retries.
Safe stderr diagnostics identify network failure versus lease rejection without
printing the capability or response details. An outage longer than the lease TTL
can still create an honest Live gap; retries never fabricate an observation.
Core service-token refresh also has a referenced ten-second abort deadline:
credential acquisition happens before the product request's own signal, and a
stalled shared refresh must not block subsequent renewals indefinitely.

Internal Projects should be configured explicitly with
`transcriptCapture: "redacted"` and `traceCapture: "tool-metadata"`. The
global policy default remains `off`.

Human archive reads are gated by the Projects app permission
`delivery.transcripts` in addition to Delivery module access. Capture metadata
does not expose Storage file IDs; the Projects app authorizes each read and
streams the bytes without returning the Storage URL to the browser.

### Production is the default target

`PROJECTS_API_URL` is deliberately optional and defaults to the deployed
production API. A normally-configured agent host therefore reaches real Projects
data without any URL configuration, instead of a local port that may not be
running.

Point it at a local `apps/projects-api` **only** while developing a change:

```bash
PROJECTS_API_URL=http://localhost:4030 pnpm --filter @876/projects-mcp dev
```

Unset it again to return to production. Note that a variable exported in the
parent shell wins over `apps/projects-mcp/.env`: Node's `--env-file` does not
override an already-set environment variable, and both `.mcp.json` and
`.codex/config.toml` pass the host's environment through. A stale
`export PROJECTS_API_URL=http://localhost:4030` in your shell profile will
therefore silently override this default for every MCP client you launch.

## Native checklist adapters

Native todos are Run Tasks, never automatically Issues. All harnesses can use
`run_tasks_sync` with stable native IDs; the Project's `nativeTaskSync` policy
must be enabled. Identical snapshots do not update work/presence timestamps.
A higher source revision only advances the ordering fence, so delayed snapshots
cannot overwrite newer state. Lists are capped at 100 tasks and two active tasks.

Native checklist ingestion excludes prompts, reasoning, transcripts, terminal
output and unrelated tool payloads. Muse reads only the verified committed todo
arguments listed below:

| Harness     | Structured checklist source                                                                          | Safe fields / identity                                                         | Decision                                                         |
| ----------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Codex       | Existing observer exposes native turn lifecycle only                                                 | Turn IDs are not checklist IDs                                                 | MCP sync only; do not inspect plan tool payloads                 |
| Muse Code   | Committed `write_todos` in the bound native session log                                              | `text`, `status`; conservative title reconciliation when native IDs are absent | Native companion mirrors raw and semantic snapshots              |
| OpenCode    | Native `todo.updated` plugin event                                                                   | `sessionID`, todo `id`, `content`, `status`; ignore all other fields           | Feasible; opt-in adapter implemented                             |
| Claude Code | Shared task lists are documented, but no supported independent filesystem schema is established here | Do not assume internal task files or read tool output                          | MCP sync only until an independent metadata contract is verified |
| Cline       | Checklist text does not establish stable row IDs for rename/reorder                                  | No title/position-derived identity                                             | MCP sync only                                                    |

Sources: [OpenCode native Todo type and event](https://github.com/anomalyco/opencode/blob/dev/packages/sdk/js/src/gen/types.gen.ts),
[OpenCode plugin events](https://docs.opencode.ai/docs/plugins/), and
[Claude Code task lists](https://code.claude.com/docs/en/interactive-mode#task-list).
Unsupported or changed event schemas are ignored; adapters never fall back to
scraping private payloads or inventing IDs.

Build this package, then import its `dist/opencode-task-plugin.js` entry from an
OpenCode local plugin file (see the native plugin guide). Enable only the supported
adapter with `PROJECTS_TASK_SYNC_OPENCODE=1` in the host environment. Supply actual
`PROJECTS_EXTERNAL_SESSION_ID`, `PROJECTS_HARNESS_SESSION_ID`,
`PROJECTS_EXECUTION_ID`, `PROJECTS_RUN_ID` and the standard operator configuration.
The plugin verifies the active native session/execution/Run linkage before every
send; the API separately enforces tenant, Project policy and mutable Run scope.
The OpenCode plugin is opt-in. Never place credentials in a plugin file.

Muse's native companion automatically mirrors committed `write_todos` calls for
its verified session and owning host. The verified Muse 1.4 session-log contract
is `runtime.session` → `assistant_tool_calls_committed` → `tool_calls[]` with
`name=write_todos` and JSON `args.todos[]` containing `text` and `status`.
Retained records are unwrapped; other tool arguments and session IDs are ignored.
Each assignment uses its own native checklist identity.

Native adapters call `delivery.tasks.ingestNativeChecklist`, which preserves
classified raw snapshots for Delivery and projects eligible semantic Tasks.
Task title/content/activeForm wrappers such as `Implement Phase 1:` reject before
semantic writes. Bookkeeping is excluded even with a `work` hint. An Issue with
the explicit `tracking-system` label permits legitimate tracking-system work.
The raw checklist and degraded sync state are inspectable in Delivery → Tasks.

Use the native todo tool while a supported mirror is healthy; do not duplicate
it through `run_tasks_sync`. Codex and Claude currently use the disclosed Projects
fallback. Trivial one-step work needs one Task or none; questions need none.

`authorization_record` stores explicit authorization evidence for the bound
native session and Issue. Grants accumulate; revocations and prohibition lifts
are explicit. `development_work_prepare` durably records its implementation
selection when native identity is available. The production MCP wrapper resolves
current permission before low-level work mutations; unknown identity/permission
and failed assignment resolution deny writes. The event log survives process
restart and is separate from MCP connection lifetime.

Shared Codex app-server hosts bind each tool call from the host-supplied
`mcpReq._meta.threadId`. This takes precedence over process environment identity;
dedicated harness processes may still use their native session environment.
An MCP transport session is never treated as a native coding session. Missing
identity continues to deny work mutations. After updating the MCP server,
restart its connection so an existing process loads the fix.

The MCP doctor probes the deployed session authorization route as well as tenant
connectivity. A missing route fails readiness with a deployment instruction;
generic route errors include the HTTP operation without query parameters.

Process wrappers observe only executions they create and own. Supplying an
interactive execution's IDs to `presence -- sleep` cannot keep that execution
Live. Existing interactive executions use the native companion, which observes
Codex and framed Muse lifecycle records and stops renewal while idle.

The hook returns immediately, coalesces bursts for 250ms, sends only changed
whitelisted snapshots, serializes requests and bounds transport to five seconds.
Failures print a fixed diagnostic and retry only on a later native event. No
background retry loop, transcript upload, or agent-blocking network call is used.

## Project identity discovery

`project_update.detectFromDirectory` reads only conventional metadata manifests
under the specified repository root. It rejects traversal/symlinks, caps each
file at 64KB and retains dependency names/languages only. Scripts, manifest bodies
and images are not sent. Manual appearance wins over detected identity.

After the identity migration, preview batched backfill with
`pnpm --filter @876/projects-mcp identity:backfill`; add `-- --apply` to write.
Backfill skips manual choices and is idempotent. Images are excluded by the
owner's instruction; appearance controls choose bundled icons or name initials.

## Package Notes

- The server requires the Node `react-server` export condition because `@876/projects/operator` imports `server-only`.
- Modernized to the MCP v2 TypeScript SDK (`@modelcontextprotocol/server` and `@modelcontextprotocol/core`).
- Supports the MCP `2026-07-28` modern protocol revision through `serveStdio()` while maintaining backward compatibility with 2025-era clients via `legacy: 'serve'`.
- Single source of truth: tool input and output contracts are declared using canonical Zod 4 schemas in `src/schemas.ts`, eliminating schema drift between advertised tool capabilities and runtime validation.
- Every tool advertises explicit tool annotations (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) for client-side approval routing.
- Successful tools return machine-readable structured output (`structuredContent`) alongside human-readable markdown text. Tool errors remain text-only so success `outputSchema` validation cannot conflict with error payloads.
- Unexpected internal failures are logged to stderr and returned to MCP clients as a stable generic error rather than exposing caught exception details.
- Serves server-wide agent guidelines and instructions (`PROJECTS_SERVER_INSTRUCTIONS`) to conforming clients.
- `issue_get` returns the full comment thread by default; `issue_comments` reads only the thread oldest first.

## Available Tools

| Tool                        | Annotations              | Purpose                                                                                    |
| --------------------------- | ------------------------ | ------------------------------------------------------------------------------------------ |
| `development_session_start` | mutable                  | Create or resume an attributed harness session.                                            |
| `development_context`       | `readOnly`, `idempotent` | Retrieve bounded issue, plan, milestone, task, execution, and development-link context.    |
| `development_policy_get`    | `readOnly`, `idempotent` | Read project-level development tracking defaults and opt-in behavior.                      |
| `development_policy_update` | mutable                  | Update project-level development tracking policy.                                          |
| `issue_plan_get`            | `readOnly`, `idempotent` | Read an issue-owned plan, optionally including its full body.                              |
| `issue_plan_upsert`         | mutable                  | Create or revise an issue plan and optionally pin its revision to a run.                   |
| `issue_plan_history`        | `readOnly`, `idempotent` | Read the revision history for an issue-owned plan.                                         |
| `run_tasks_list`            | `readOnly`, `idempotent` | List durable issue tasks with the selected run's latest attempt when run-scoped.           |
| `run_tasks_create`          | mutable                  | Create durable issue work, optionally starting an attempt on a run.                        |
| `run_tasks_sync`            | mutable                  | Apply a policy-enabled harness-native task snapshot with revision and authority checks.    |
| `workspace_get`             | `readOnly`, `idempotent` | Retrieve tenant details and projects with open-issue counts.                               |
| `projects_list`             | `readOnly`, `idempotent` | List and filter projects by status, lead, query, or archive status.                        |
| `project_get`               | `readOnly`, `idempotent` | Retrieve details for a project by ID or key.                                               |
| `project_create`            | mutable                  | Create a new project.                                                                      |
| `project_update`            | mutable, `destructive`   | Update or clear project metadata, status, health, dates, lead, or defaults.                |
| `issues_list`               | `readOnly`, `idempotent` | List and filter issues by project, status, priority, assignee, label, or update timestamp. |
| `issue_get`                 | `readOnly`, `idempotent` | Retrieve full issue details, description, and comments.                                    |
| `issue_create`              | mutable                  | Create a new issue in a project or Triage.                                                 |
| `issue_update`              | mutable, `destructive`   | Update, replace, or clear issue fields, assignments, labels, and work structure.           |
| `issue_comment`             | mutable                  | Add a comment to an issue.                                                                 |
| `issue_comments`            | `readOnly`, `idempotent` | Read an issue's comment thread oldest first.                                               |
| `issue_events`              | `readOnly`, `idempotent` | Retrieve chronological lifecycle and audit events for an issue.                            |
| `labels_list`               | `readOnly`, `idempotent` | List all configured labels in the workspace.                                               |
| `label_create`              | mutable                  | Create a new issue label.                                                                  |
| `work_item_types_list`      | `readOnly`, `idempotent` | List active work item types before assigning a type to an issue.                           |
| `workflow_states_list`      | `readOnly`, `idempotent` | List active workflow states before assigning a state to an issue.                          |
| `milestones_list`           | `readOnly`, `idempotent` | List a project's milestones, optionally filtered by status.                                |
| `milestone_get`             | `readOnly`, `idempotent` | Retrieve one project phase by ID.                                                          |
| `cycles_list`               | `readOnly`, `idempotent` | List cycles, optionally filtered by project and status.                                    |
| `cycle_get`                 | `readOnly`, `idempotent` | Retrieve one cycle with progress and throughput.                                           |
| `task_lists_list`           | `readOnly`, `idempotent` | List task lists for one project with progress.                                             |
| `time_entries_list`         | `readOnly`, `idempotent` | List time entries by user, project, issue, window, or approval.                            |
| `time_summary`              | `readOnly`, `idempotent` | Summarize logged time grouped by project, user, issue, or day.                             |
| `report_work`               | `readOnly`, `idempotent` | Read the work report for a window.                                                         |
| `report_health`             | `readOnly`, `idempotent` | Read the project health report.                                                            |
| `report_time`               | `readOnly`, `idempotent` | Read the time report grouped by project, user, or issue.                                   |
| `report_budget_variance`    | `readOnly`, `idempotent` | Read the budget variance report for a window.                                              |
| `report_workload`           | `readOnly`, `idempotent` | Read the workload report for a window.                                                     |
| `templates_list`            | `readOnly`, `idempotent` | List project templates available for new projects.                                         |
| `template_get`              | `readOnly`, `idempotent` | Retrieve one project template by ID.                                                       |
| `custom_modules_list`       | `readOnly`, `idempotent` | List custom modules configured in the workspace.                                           |
| `custom_records_list`       | `readOnly`, `idempotent` | List records in one custom module with optional filters.                                   |
| `custom_record_get`         | `readOnly`, `idempotent` | Retrieve one custom module record by module and record ID.                                 |
| `activity_list`             | `readOnly`, `idempotent` | List recent project activity with cursor pagination.                                       |
| `wiki_page_get`             | `readOnly`, `idempotent` | Retrieve one wiki page by project and slug or ID.                                          |
| `time_entry_create`         | mutable                  | Log a time entry for a project. Requires `projects:write`.                                 |

The update tools are intentionally not annotated as idempotent: the Projects API advances `updatedAt` on each update call, and update inputs can clear or replace existing values. The conservative annotations prevent clients from treating those writes as safely repeatable or additive-only.

## Client Configuration

### Claude Code / Generic MCP (`.mcp.json`)

The `mcp` command rebuilds the bundle and then serves it from `dist`, so
MCP clients always boot a fast, deterministic entry instead of a `tsx`
cold start. It loads `apps/projects-mcp/.env` when present, so an `env`
block is only needed to override those values. Never map
`API_876_SECRET_KEY` from an `x-internal-key` value: service-token exchange
requires an `876_sk_...` platform key, and a host-provided variable shadows
the package `.env`.

```json
{
  "mcpServers": {
    "876-projects": {
      "type": "stdio",
      "command": "pnpm",
      "args": ["--filter", "@876/projects-mcp", "--silent", "mcp"],
      "env": {
        "API_876_SECRET_KEY": "876_sk_live_your_platform_key",
        "PROJECTS_ORGANIZATION_ID": "org_your_org_id",
        "PROJECTS_DEFAULT_USER_ID": "usr_your_user_id"
      }
    }
  }
}
```

### Muse Code (repository `.mcp.json`)

Muse Code reads the repository `.mcp.json` when the process starts, so start
a new Muse process after changing MCP configuration. The workspace must be
trusted (`muse exec --trust-workspace ...` for headless runs, or accept the
interactive trust prompt). No `.mcp.json` change is needed: the existing
`876-projects` stdio entry already suits Muse. Credentials stay in
`apps/projects-mcp/.env` (loaded via `--env-file-if-exists=.env`); Muse does
not forward every parent-shell variable to the stdio child, so do not rely
on ambient exports. For persistent credentials across worktrees and fan-out,
prefer a user-level `~/.config/muse/settings.json` `876-projects` server
entry with an `env` map: Muse merges user and project server definitions, so
machine credentials survive fresh worktrees that lack the untracked package
`.env`, while the repository keeps owning the portable command. Use `/mcp`
to confirm `876-projects` is `connected`; the model-facing tools appear
under the `mcp__876_projects__` prefix. Do not mark the server `required`: a
Projects outage must degrade tracking, never disable the harness. When the
server is unreachable, agents continue immediately and leave
`.876/pending-tracking/` reconciliation metadata.

### Codex (`.codex/config.toml`)

```toml
[mcp_servers.876-projects]
command = "pnpm"
args = ["--filter", "@876/projects-mcp", "--silent", "mcp"]
env_vars = [
  "PROJECTS_API_URL",
  "API_URL",
  "API_876_SECRET_KEY",
  "PROJECTS_ORGANIZATION_ID",
  "PROJECTS_DEFAULT_USER_ID",
]
default_tools_approval_mode = "writes"
```

## Progressive guidance rollout

`guidance_resolve` returns applicable required cards, release/core versions and
objective compliance warnings; use `mode: "catalog"` for discovery.
`guidance_get` reads a published body with optional immutable revision/digest.
Resources use `projects-guidance://system/{slug}/{revision}` with byte-identical
bodies and digests. Neither transport fetches guidance during initialize.

The default `PROJECTS_GUIDANCE_MODE=shadow` retains the existing initialize
contract. Explicit `canary` mode uses the small bundled candidate; it does not
publish server revisions or authorize broad cutover. Seed import is
`pnpm --filter @876/projects-api guidance:seed`; it creates drafts only.

Delegated workers can supply `PROJECTS_DELEGATION_TOKEN` without a platform key;
the server enforces own-resource routes and capabilities on every request.
The experimental `dist/opencode-presence-plugin.js` is an opt-in native OpenCode
plugin (`PROJECTS_PRESENCE_OPENCODE=1`) requiring actual native/session/execution
lineage. It is not labeled fully Live-capable until real active/idle/resume
acceptance passes. See [guidance architecture](../../docs/architecture/projects-guidance.md).

## Live admission runtime (PROJ-753)

Managed substantive work requires current exact admission: the harness
hook calls `876-guard`, which holds the call while the resident
`876-broker` repairs, then releases or denies with exit 2 and a factual
reason. Presence is the hard gate; todo sync is a soft obligation.
Guidance hooks inject scenario cards (startup/resume/presence-loss)
selected from trusted facts; enforcement lives in the deny, never in
card wording. See `@876/live-runtime` (`packages/live-runtime/README.md`)
for the broker/guard/certify/provenance operator surface and the
support matrix.

## Work structure discovery

Use `work_item_types_list` and `workflow_states_list` before creating or updating an issue so its type and state keys are valid. For a project's milestones, call `milestones_list` with its ID, for example `{ "projectId": "prj_console", "status": "open" }`.

## Formal GitHub tracking

Projects is the authoritative internal tracker. GitHub is a selective formal
publication layer for standalone bugs, features and significant tasks. Tiny
fixes and Delivery execution details remain internal. See
[the agent guide](../../docs/projects/mcp-agent-guide.md#selective-formal-github-publication).
The formal renderer lives at `@876/projects/formal-issue`; publication API and
MCP tools are implemented in the Projects external-work-items modules described
below.

## GitHub issue integration

The seven Projects-aware tools are `github_issue_preview`, `github_issue_publish`,
`github_issue_link`, `github_issue_get`, `github_issue_refresh`,
`github_issue_update`, and `github_issue_unlink`. Preview/get are read-only; all
other operations require `projects:write`, including local snapshot refresh.
Publication requires an existing work item and reviewed structured formal content.
Possible duplicates require conscious acknowledgement; uncertain creation retries
recover the original publication rather than creating another issue. Updates need
the current hash from get and explicit approval to overwrite direct GitHub edits.
GitHub state, bodies and discussions never own internal Delivery state.

Configure workspace App installations and project repository/type mappings before
use. See [integration architecture](../../docs/architecture/projects-formal-github-issues.md).
