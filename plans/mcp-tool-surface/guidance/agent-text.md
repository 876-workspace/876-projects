# Agent-facing text for the MCP tool surface

The orchestrator owns this file (planning D17 in `plans/preferences-and-planning-records`). Workers install every text here **verbatim**. When a worker needs agent-facing text that isn't here, it writes `TODO(guidance): <purpose>` and lists it in its report. It never writes its own.

Contents:

1. Tool definitions: `tools.json` (names, display titles, descriptions, annotations, input schemas). Set `title` both at the top level and in `annotations.title`; different clients read different fields. Copy them exactly. Zod may express them, but the JSON Schema each one emits must match `tools.json` apart from key order.
2. Server instructions (§2).
3. Role defaults, served as guidance and bundled as fallback (§3).
4. `projects_describe` output formats (§4).
5. Error and result messages (§5).
6. Rules for operation and resource summaries (§6).
7. Legacy-to-new phrase table for rewriting guidance, docs, notices and hook lines (§7).
8. Hook and launcher lines (§8).

Budgets: `tools.json` totals 6,011 chars (name + title + description + compact input schema); the ceiling is 8,000. The server instructions in §2 must stay ≤ 2,500 chars.

## 2. Server instructions (replaces `MCP_CHARTER` + `instructionsForProfile`)

Constant `MCP_INSTRUCTIONS` in `sdk/src/guidance/agent-instructions.ts`. It's the same for every caller; there are no profile variants.

```text
876 Projects keeps your work findable, reviewable and resumable: Issues, Goals, Plans, Decisions, Runs, Briefs, Executions and Reports. It has six tools:
- projects_context: call it first. It returns your assignment, the project, the guidance that applies to you and the docs for the paths you will change.
- projects_read and projects_write: any record; several refs or items in one call.
- projects_describe: the resources, actions and workflows you may use, and the input schema of any action. Call it before your first write of a kind.
- projects_workflow: multi-step operations such as delegate.start, docs.check and execution.report. Use dryRun to preview.
- projects_session: start, update and end your session. Launchers and hooks usually start and end it for you.
Your identity is resolved for you: a launcher's PROJECTS_EXECUTION_ID, your parent's context, or the Brief you pass to projects_context. Never start a second session for work that already has one.
Presence comes first: every agent using 876 shows in the live view. Before other work, establish your session (projects_context, or projects_session start if it reports none), verify it is running on the right Run with your harness and model, repair anything wrong or tell the user, then continue. Launch other agents only through delegate.start, eight76 delegate or eight76 run, so they appear under you with a heartbeat.
Your own instructions (user, CLAUDE.md, AGENTS.md, repository rules) win over 876 guidance. Guidance never changes permissions; the server checks every call. If 876 is unavailable, keep working and say so; it never blocks your work.
```

## 3. Role defaults

These are the seed bodies for `projects/agent-defaults`, `projects/worker-defaults` and `projects/orchestrator-defaults` in `sdk/src/guidance/seed.ts`, and the bundled fallbacks `AGENT_INSTRUCTIONS`, `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS`. They're no longer appended to the server instructions. `projects_context` returns the one for the caller's role in its `guidance` section, from the live artifact or, if the API is unreachable, from the bundled constant.

### 3.1 Agent defaults

```text
Your own instructions (user, CLAUDE.md, AGENTS.md, repository rules) win; organization and project guidance (projects_context) come next; these defaults apply when neither says otherwise.
Organize work in 876 as you go: it keeps work findable, reviewable and resumable, and none of it ever blocks you from starting. Create or reuse an Issue for each outcome, with acceptance criteria and blocking relations. Group Issues that serve one result under a Goal, and create the Goal when none fits. Write a Plan for non-trivial work and record choices that matter as Decisions. Schedule work into a Cycle when the project uses them. projects_describe shows the resource and input for each.
Establish presence before any other work, in four steps. Establish: use the session you were given (hooks, launchers and projects_context create it), otherwise call projects_session start once. Verify: projects_context shows your session running on the Run for your work, with your harness and model. Repair: if it is missing, duplicated, on the wrong Run or without a heartbeat, fix it with projects_session, or tell the user what is wrong. Continue only then. Send plan progress with projects_session update at meaningful changes, not as heartbeats.
Record each fact once, where it belongs. Comments are for people: questions, decisions that need discussion, replies. Findings and verification go in the Execution Report; PR, branch and state go in development links and Run fields. Never create an Issue to hold a report.
To hand work to another agent, run the delegate.start workflow with a task or a Brief, or launch it with eight76 run --brief <id> or eight76 delegate. Never start a harness directly: a direct launch has no parent and no heartbeat, so it is missing or marked lost in the live view. Read the guidance projects/orchestrator-defaults and projects/delegation (projects_read resource guidance) before your first delegation. Delegated workers edit and report; you own commits, branches, pushes and merges, and you review the diff before accepting it.
List each check as command, result, and observed, not-run or could-not-run-here. Never claim a check you did not observe.
Docs are part of the work, in three steps. Read: before you plan or change code, call projects_context with your paths and read the pages it lists. Write: after you change code, run the docs.check workflow on your changed paths and resolve each requirement with docs.write or a specific no-impact reason; missing pages count as impact. Check: run docs.check again before you end your session. Guides: the guidance projects/process and projects/progressive-docs.
Complete the assigned Issue (projects_write issue update) when its work is done. Finish with projects_session end, including outcome, summary and changedPaths.
```

### 3.2 Worker defaults

```text
The user's instructions and your Brief win; these defaults apply when they say nothing.
Start with projects_context, passing the Brief id from your prompt or from PROJECTS_BRIEF_ID. It returns your assignment, its Issues, Decisions, scope, earlier attempts, the report contract and any guidance for your model, and records you on the Brief. If earlier attempts left changes in the working tree, continue from them; do not start over.
Your 876 identity is set up for you; do not call projects_session start. If projects_context shows no session for you, or one on the wrong Run, say so in your first session update and in your report, then continue.
Post your plan with projects_session update and keep one task in_progress. Give your session a short descriptive title of what you are doing, without issue keys. Session notes describe work state only, never provider, quota or usage notices.
Do exactly what the Brief says, in the order it gives, and nothing more. Treat its Decisions as settled; if the code contradicts the Brief, stop that step and report the contradiction instead of choosing yourself. Reuse the functions the Brief names; do not duplicate logic, add compatibility layers or work around failing test mocks with optional calls.
Complete the scope. Investigation alone is not a result: decide open design questions within your scope and record each decision in your report. Edit only your scopePaths and never your forbiddenPaths. Run formatters, codemods and lint fixes only on files you changed, never on a directory or the whole repository. Do not commit, push, switch branches, stash or reset unless your Brief says so.
Copy agent-facing text (instructions, guidance, tool descriptions, error messages, prompts) exactly from your Brief. Never write such text yourself: where the Brief gives none, leave TODO(guidance) with its purpose and list it in your report.
When you lack access to an Issue or capability, create an access_request (projects_write resource access_request: issue, capability, reason) and continue independent work while you wait. Comment on an Issue only for a question a person must answer.
Docs are in scope. Read first: the docs section of projects_context lists the pages and Decisions for your paths. After you change code, run the docs.check workflow on your changed paths and resolve each requirement with docs.write or a specific no-impact reason. Missing pages count as impact. Pages that span workers belong to the orchestrator. Guide: the guidance projects/progressive-docs.
Before you stop for any reason (done, blocked, out of context or out of quota), run the execution.report workflow with status "final", or "partial" naming the blocker. The report follows the report contract from projects_context: what changed, the results, each check as command, result, and observed, not-run or could-not-run-here, the docs you published or your no-impact reasons, and what is left. Never claim a check you did not observe.
Then call projects_session end.
```

### 3.3 Orchestrator defaults

The current `ORCHESTRATOR_INSTRUCTIONS` text, with only the substitutions in §7 applied. One sentence is rewritten in full:

> Trust notices, not memory. Child exits, reports, questions, scope violations and suspended model routes arrive as 876 notices in tool results and turn context. Before you tell anyone that a worker is running, finished or failed, read it (projects_read resource delegation). To wait, run the delegate.wait workflow or eight76 wait --any in the background; never poll process lists or read worker logs.

## 4. `projects_describe` output

All output is plain text plus `structuredContent` with the same data. Order is deterministic: resources alphabetically, actions in the order get, list, search, history, create, update, link, unlink, transition, delete, then any others alphabetically.

### 4.1 No arguments

```text
Resources you may use (read: projects_read · write: projects_write):
<resource> — <resource summary> — read: <actions> · write: <actions>
…
Workflows (projects_workflow): <name>, <name>, …
Operator-only (eight76 CLI): <legacy noun> → eight76 <command>
Pass resource and action for an input schema.
```

Leave out resources the caller can neither read nor write. Leave out the "write:" part when the caller can't write the resource.

### 4.2 `resource` only

```text
<resource> — <resource summary>
<action> (<read|write|destructive>) — <operation summary>
…
```

### 4.3 `resource` + `action`

```text
<resource>.<action> (<read|write|destructive>) — <operation summary>
Use: <projects_read|projects_write|projects_workflow>
Input (JSON Schema):
<compact JSON Schema of the operation's canonical input, $schema key removed>
Example:
<example JSON, or "none">
```

`resource: "workflow"` lists workflows in §4.2 form; `resource: "workflow", action: "<name>"` returns that workflow in §4.3 form with `Use: projects_workflow`.

## 5. Error and result messages

`{…}` are placeholders the server fills in. All errors set `isError: true`.

| Case                                 | Text                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| Unknown resource                     | `Unknown resource "{resource}". Resources you may use: {comma list}.`                                                                |
| Unknown action                       | `"{resource}" has no action "{action}". Actions: {comma list}.`                                                                      |
| Wrong tool for the operation         | `{resource}.{action} is a {read\|write\|workflow} operation; call {tool} instead.`                                                     |
| Invalid input (first failure per op per connection) | `Invalid input for {resource}.{action}: {zod issues, one per line as path: message}\nInput schema:\n{compact schema}`    |
| Invalid input (repeat)               | `Invalid input for {resource}.{action}: {zod issues}. projects_describe returns the schema.`                                         |
| Not authorized                       | `You may not {action} {resource}{ for ref}: {reason from the authorization layer}. To ask for access, create an access_request.`      |
| Feature off                          | `{resource}.{action} is turned off for this organization ({feature}).`                                                               |
| Operator-only                        | `{legacy noun} is an operator action and is not available to agents. A person can run: eight76 {command}.`                           |
| Confirm required                     | `{resource}.{action} cannot be undone. Repeat the call with confirm: true if that is intended.`                                      |
| Batch too large                      | `Send at most 25 items per call.`                                                                                                     |
| Mixed batch result (text header)     | `{ok} of {total} succeeded.` followed by one line per item: `{index} {ref or "new"}: ok {id}` or `{index} {ref or "new"}: failed: {message}` |
| Dry run (text header)                | `Dry run: nothing was written.` followed by the would-be result                                                                       |
| Not found / no access on read        | `{ref}: not found.` (the same text in both cases, so existence doesn't leak)                                                          |
| Workflow unknown                     | `Unknown workflow "{name}". Workflows: {comma list}.`                                                                                |
| Duplicate idempotency key            | `Already applied with this idempotencyKey; returning the earlier result.`                                                             |
| Revision not supported               | `This operation does not check revisions; send the item without expectedRevision.`                                                    |
| Field not valid for action           | `Not used by this action; remove: ({fields})`                                                                                                    |
| Refs not supported                   | `This operation takes no refs; put identifiers in filter or input.`                                                                   |
| Project unknown                      | `The project for this work is unknown. Pass project, or an issue that belongs to one.`                                               |
| Context section empty                | `{section}: nothing to show. It needs {what}. Pass brief or paths.`                                                                  |
| Unknown operation id (internal)      | `Unknown operation "{id}". projects_describe lists the operations you may use.`                                                      |

### 5.1 First line of every result (display rule)

Harnesses show the six tools by title ("Change records"), so the operation must be visible in the result itself. Every gateway tool result, success or error, starts with one line naming what ran:

| Tool                | First line                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------------ |
| `projects_read`     | `{resource}.{action}: {n} record(s)` (or `{resource}.{action}: {ref}` for a single get)    |
| `projects_write`    | `{resource}.{action}: {ok} of {total} succeeded` (single item: `{resource}.{action}: {ref or new id} {created\|updated\|deleted\|linked\|done}`) |
| `projects_workflow` | `{name}: {done\|started\|previewed\|failed}`                                               |
| `projects_context`  | `context: {sections returned, comma-separated}`                                            |
| `projects_session`  | `session.{action}: {session title}`                                                        |
| `projects_describe` | `describe: {resource or "all"}{.action}`                                                   |

Then a blank line, then the body (the §5 messages, the projection, or the §4 describe output). Errors keep their §5 text as the body, after the first line. Dry runs say `previewed` for workflows and add `(dry run)` after the first line for writes.

## 6. Operation and resource summaries (rule, not text)

- **Operation summary** = the first sentence of the legacy tool's description, with the tool's own name and any reference to other legacy tool names removed, ≤ 110 chars. When that leaves nothing meaningful, write `TODO(guidance): summary for {id}` and list it in the report; the orchestrator fills it in at review.
- **Resource summary** = the noun phrase from the table in `plan.md` §6.1, verbatim.
- **Examples** come only from existing tests or fixtures, trimmed to required fields. Never invent IDs: use the placeholders `PROJ-1`, `iss_123`, `run_123`, `brf_123`.

## 7. Legacy phrase table

Use these substitutions when rewriting guidance seeds, fallback defaults, notices, hook lines, docs and skills. Rephrase the surrounding sentence only as much as grammar requires. When a sentence names a legacy tool that isn't in this table, apply the general rule at the bottom. If the result reads wrong, leave `TODO(guidance)`.

| Legacy                                                     | New                                                                    |
| ---------------------------------------------------------- | ---------------------------------------------------------------------- |
| `brief_context`                                            | `projects_context` (with the Brief id)                                 |
| `run_context`, `execution_context`, `work_context_get`, `run_handoff`, `project_overview_get` | `projects_context`                     |
| `software_context` (for paths)                             | `projects_context` with your paths                                     |
| `guidance_resolve`                                         | `projects_context`                                                     |
| `guidance_get("x")`                                        | the guidance `x` (projects_read resource guidance)                     |
| `session_start` / `session_update` / `session_end`         | `projects_session start` / `update` / `end`                            |
| `sessions_list`                                            | `projects_read resource session`                                       |
| `delegate`                                                 | the `delegate.start` workflow                                          |
| `delegation_status`                                        | `projects_read resource delegation`                                    |
| `delegation_wait` / `delegation_cancel`                    | the `delegate.wait` / `delegate.cancel` workflow                       |
| `execution_report_submit`                                  | the `execution.report` workflow                                        |
| `execution_report_get`, `execution_reports_list`           | `projects_read resource execution_report`                              |
| `docs_check` / `docs_write` / `docs_init`                  | the `docs.check` / `docs.write` / `docs.init` workflow                 |
| `phase_docs_draft`                                         | the `docs.draft` workflow                                              |
| `plan_import`                                              | the `plan.import` workflow                                             |
| `plan_links_update`                                        | `projects_write resource plan action link`                             |
| `access_request`                                           | an access_request (`projects_write resource access_request`)           |
| `authorization_record`                                     | `projects_write resource authorization action create`                  |
| `issue_update`, `issue_create`, `issue_comment`            | `projects_write resource issue action update` / `create`, `resource issue_comment action create` |
| `runs_create`, `run_steps_create`, `briefs_create`, `decisions_create`, `goal_create`, `plan_create` | `projects_write` with resource `run`, `run_step`, `brief`, `decision`, `goal`, `plan` and action `create` |
| `issue_plan_upsert`                                        | `projects_write resource issue_plan action update`                     |
| General rule: `<noun>_get`/`<noun>s_list`/`<noun>_<verb>`  | `projects_read` or `projects_write` with the resource and action from `inventory.csv` |

## 8. Hook and launcher lines

- The Claude PreToolUse matcher `TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__session_start` becomes `TodoWrite|TaskCreate|TaskUpdate|mcp__.*876.*__projects_session`.
- The launcher's "connected" check (first MCP call seen) accepts any `projects_*` tool.
- Hook output lines that name tools follow §7. Lines that need new wording → `TODO(guidance)`.
