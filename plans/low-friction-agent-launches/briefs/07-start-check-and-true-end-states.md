# Start check and true end states

## Objective

A session that cannot do its job says so in its first minute, and a session that stopped unfinished is never shown as completed.

## Scope

- `mcp/src/gateway/context.ts`, `context-sections.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/gateway/session.ts`
- `apps/api/src/modules/agent-sessions/`, `apps/api/src/modules/delivery/delivery.report-service.ts`, `delivery.notice-service.ts`, `delivery.repository.ts`, `delivery.status-cascade.ts`, `delivery.schemas.ts`, `delivery.context-service.ts`
- `sdk/src/types/agent-sessions.ts`, `sdk/src/delegations.ts`
- `cli/src/end-reason.ts`, `cli/src/daemon/end-face.ts`, `classify.ts`, `resume-command.ts`, `restart-command.ts`, `report-fallback.ts`, `cli/src/integration/hook-notices.ts`
- `src/features/agents/presence/`, `src/features/fleet/queue-rota-model.ts`, `src/features/delivery/components/runs-grid-model.ts`
- The tests beside these files

Read `../plan.md`, `../decisions/D05-end-state-of-a-blocked-session.md` and Decisions 1 to 3 in `../decisions/` first. Phase 5 must be in your branch.

## Requirements

### 1. Start check

The launch stores what was asked for: type, parent, Issue, Brief, tool, model, folder and rights. `launchSelection` already holds a part. The first `projects_context` of a launched session compares that with what is true and returns a short "Start check" section.

| Compared | When it differs |
| --- | --- |
| Type | Corrected on the session |
| Parent, or none | Corrected, under the rules of Decision 2 |
| Issue or Brief | Corrected, unless the session has already moved to another by itself |
| Model or tool | Reported. The observed value is stored |
| Folder and Git branch | Reported |
| May commit and push, for an orchestrator | A read-only look: the folder is a Git checkout and has a remote. Reported when not |
| 876 tools and token | Reported when the token lacks what the type needs, with the missing names |

- The API makes the corrections, for the session's own record only, with the session's own credential. A session cannot use this to give itself another type or more rights: only the stored request counts.
- When something it cannot correct keeps the session from its job, it sends one notice to its launcher, or to the person who launched it when it has no parent. The instructions then tell the agent to report and stop.
- When all is right the section is one line. A session that nobody launched gets no section.

### 2. Blocked sessions

- Add the outcome `blocked` to `AGENT_SESSION_OUTCOMES` in `sdk/src/types/agent-sessions.ts`, with execution status `interrupted`.
- `execution.report` and `projects_session end` take `blocker`, a text of up to 500 characters. A last report with result `partial` and a blocker gives the outcome `blocked`. `partial` without one stays `handed_off`.
- Apply it in all three places that decide an outcome: the end of a session in `agent-session.service.ts`, the reconcile in `agent-session.repository.ts`, and `cli/src/end-reason.ts`.
- When a session ends as blocked, its launcher and the person who owns the delivery get one notice at once, with the blocker, the Issue and the command `eight76 restart --execution <id>`. Use the existing notices and inbox.
- `eight76 restart` and `eight76 resume` accept a blocked session. Today they refuse `handed_off` as finished; keep that.
- Screens show "Blocked" with the reason, in the existing warning style. The session stays in the live view and on the fleet board until it is restarted, handed over, or dismissed with the existing action.
- Go through every place that lists outcomes (search for `handed_off`) and decide each one. No count of completed work includes a blocked session.

### 3. In review only with a pull request

`advanceIssuesForFinalReport` in `delivery.report-service.ts` moves the Issue to In review whenever one worker's final report says completed. Change the rule:

- The Issue moves to In review when an open pull request is linked to it, or when one is linked later.
- Without a pull request, a completed report leaves the status and adds the report to the Issue as it does now.
- Work with no repository, such as research or documentation, moves when its last open worker has completed. Decide this from the Brief's kind and the project's repositories, and describe the rule in the report.
- `delivery.plan-reconcile.ts` and `sdk/src/issue-delivery-projection.ts` follow the same rule through one shared function.

### 4. Unfinished children

The refusal `agent-sessions/unfinished-children` lists the children only in its details. Put their ids, titles and states into the message, and say how to acknowledge or cancel them. Children that ended, were cancelled or were acknowledged before do not count. The report of 19 December 2026 says that cancelled children still did; prove it with a test before you change it.

### 5. One notice for one final report

A worker filed three final reports with the same summary within a minute, and its parent got three notices. The notice is deduplicated by report id (`report:<id>` in `delivery.notice-service.ts`), and each filing makes a new report.

- Find out why the worker files again: a refused field, an unclear answer, or a retry after a timeout. Repair that cause, and name it in the report.
- A final report whose content equals the current one returns that report, and creates no new report and no notice. `delivery.report-service.ts` already compares two reports field by field; use that function.
- A changed final report replaces the earlier one and sends one notice that says "updated its final report".
- The answer to a saved report says plainly that it is saved and that nothing more has to be filed.

## Constraints

- No new execution status.
- A notice is sent once per event, also when a call is repeated.
- Correcting a parent never creates a session.

## Out of scope

Restarting blocked sessions automatically.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change.
- Typecheck of `sdk`, `cli`, `mcp`, `apps/api` and the web app.
- New tests: every row of the start check; a worker that asks for the orchestrator type; a blocked end through each of the three paths; three workers on one Issue of which one finishes; a pull request opened after the report; and the same final report filed three times, also at the same moment.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/07-start-check-and-true-end-states.md`.
