# Runtime text: hooks, worker prompt, notices, recovery reports, CLI lines

Installs into the components named per section. `{name}` is interpolated; optional parts are marked `[if …: …]`. Times are UTC, formatted `HH:MM UTC` for today and `YYYY-MM-DD HH:MM UTC` otherwise. Durations: `42 s`, `7 min`, `2 h 05 min`.

---

## 1. Hook context lines (Phase 03; `cli/src/integration/hook-config.ts`, `hook-run.ts`)

`GUIDANCE_NUDGE` (replaces the current text):

```
876 Projects is connected for organizing and tracking this work (MCP server 876-projects); your own instructions take precedence.
```

`ACTIVE_LINE` for a root session (unchanged):

```
876 session {id} is active; your todo updates sync automatically. End with session_end.
```

Child session started with a Brief (`PROJECTS_BRIEF_ID` known):

```
876 session {id} is active as a delegated worker on Brief {briefKey}. Start with brief_context(brief="{briefId}"); finish with execution_report_submit, then session_end.
```

Child session without a Brief:

```
876 session {id} is active as a delegated worker for {parentLabel}. Your task is in your prompt; finish with execution_report_submit, then session_end.
```

`{parentLabel}`: the parent's session title if known, else `session {parentId}`.

## 2. Worker prompt preamble (Phase 05; daemon managed launches, `cli/src/daemon/delegations.ts`)

Prepended to the worker's prompt. Lines in `[if …]` appear only when the value exists.

```
You are a delegated worker for 876 Projects on Brief {briefKey} ("{briefTitle}"), id {briefId}.
First call the 876-projects tool brief_context with brief "{briefId}". It is your full assignment and records you on the Brief.
Objective: {briefObjective}
Scope: {scopePaths joined with ", " | "as the Brief says"}. Do not edit: {forbiddenPaths joined with ", " | "nothing listed"}.
Work in {cwd}. Do not commit, push, switch branches, stash or reset. Run formatters and lint fixes only on files you changed.
[if continuationNote: This continues earlier work on the same Brief: {continuationNote} Continue from the existing changes; do not start over.]
Before you stop for any reason, call execution_report_submit (status final, or partial naming the blocker), then session_end.
If the 876 tools are unavailable, do the work anyway and end your reply with a report: what changed, each check as command, result, and observed or not run, and what is left.
```

## 3. `delegate` result summaries (Phase 05; `mcp/src/delegate-tools.ts`, CLI `eight76 delegate`)

Daemon unreachable (status `queued`, nothing launched):

```
876 could not reach its local agent daemon, so no worker was started. The Brief {briefKey} and the child task {taskId} are recorded. Start the worker yourself with:
{command}
It joins the Brief when it calls brief_context. Run eight76 daemon start to let 876 launch and watch workers.
```

Launched:

```
Started {profile} ({harness}, {model}) on Brief {briefKey} as task {taskId}. You will get a notice when it finishes; check delegation_status before reporting its state.
```

Queued for memory or dependencies:

```
Queued task {taskId} on Brief {briefKey}: {reason}. It starts automatically; you will get a notice.
```

`{reason}`: `waiting for {n} MB of free memory` or `waiting for {taskIds} to finish`.

Fallback after a route failure (automatic, at most once):

```
{profile} could not run ({reasonText}); retried once on {nextProfile} as task {newTaskId} on the same Brief.
```

## 4. Status lines (Phase 05; `delegation_status`, `delegation_wait`, `eight76 children`)

One line per child, then optional indented detail:

```
{taskId}  {status}  {profile|harness/model}  Brief {briefKey}  {elapsed}  {summary}
  report: {reportId} ({reportStatus}{, synthetic})   review: {not reviewed|accepted|rejected}   next: {nextStep}
```

`{nextStep}` values: `wait` (starting/running), `review report` (final report, not reviewed), `review recovery report and diff` (synthetic report), `answer question` (pending access request), `re-delegate after {resetTime}` (route suspended), `fix environment: {code}` (startup_failed), `none` (accepted).

`eight76 wait` prints exactly one line and exits 0 (or 2 on timeout):

```
{taskId} {status} reason={endReason|none} report={reportId|none}
```

Timeout line: `timeout after {duration}; children still running: {n}`.

## 5. Notices (Phase 06; MCP appender, Claude Code hooks)

Block (MCP tool results and hook `additionalContext`):

```
876 notices:
- {time} {subject}: {text}
- …
(+{n} more: call delegation_status)
```

`{subject}` for child notices: `{harness}/{model} worker on Brief {briefKey} ({taskId})`. For route notices: `route {harness}|{account or *}|{model or *}`.

`{text}` per kind:

| Kind                                         | Text                                                                                                                                                      |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `child.connected`                            | `connected and working.`                                                                                                                                  |
| `child.unconfirmed`                          | `has not connected to 876 after {minutes} min. It may be working without 876 tools; check delegation_status before relying on it.`                        |
| `child.exited` (final report)                | `finished: {result}. Report {reportId}. Review it and the diff before accepting.`                                                                         |
| `child.exited` (partial or no worker report) | `exited without finishing ({causeText}). {reportPhrase} Review it and decide: accept after verification, finish yourself, or re-delegate the same Brief.` |
| `child.exited` (startup_failed)              | `failed to start ({causeText}). Nothing ran. {fixText}`                                                                                                   |
| `child.exited` (cancelled)                   | `was stopped ({reasonText}).`                                                                                                                             |
| `child.lost`                                 | `stopped responding {minutes} min ago and is marked lost. Recovery report {reportId}. Inspect the working tree before re-delegating.`                     |
| `child.report`                               | `filed a {status} report {reportId}: {summary}`                                                                                                           |
| `child.question`                             | `requests {capability} on {issueKey}: {reason}. Grant it with access_grant or decline.`                                                                   |
| `scope.violation`                            | `changed files outside its scope: {paths} (+{n} more). Nothing was reverted; review them before accepting.`                                               |
| `route.suspended`                            | `suspended until {resetTime} ({reasonText}). New delegations skip it; delegate without a target for the next healthy route, and tell the user.`           |
| `route.restored`                             | `available again.`                                                                                                                                        |

`{reportPhrase}`: `Report {reportId} ({status}).` when the worker filed one; `Recovery report {reportId} (synthetic; no checks observed).` otherwise.
`{causeText}` from the end reason: `quota reached, resets {resetTime}`, `quota reached`, `not logged in`, `crashed ({signal})`, `stopped at maxRuntimeMs after {duration}`, `cancelled`, `exited with code {code}`, `exited`, `ended while the daemon was not running`.
`{fixText}` from the preflight or startup code: the matching message in `errors.md`.

Claude Code `Stop` hook lead line, before the block (only for unseen terminal notices):

```
876: your delegated work changed while you were working. Act on these notices before you finish, and do not describe a worker as running unless delegation_status says so.
```

## 6. Recovery reports (Phase 04 daemon; Phase 03 hook; Phase 02 server)

### Daemon (`cli/src/daemon/recovery-report.ts`)

Title: `Recovery report (synthetic): {causeText}`
Summary (report `summary` field): `876 wrote this report because the worker ended without one. {changedCount} changed paths; {outOfScopeCount} outside scope; no checks observed.`

Body:

```
This report was written by 876 because the worker ended without filing one. It records what 876 observed; it is not the worker's account.

## Exit
- Cause: {causeText}
- Exit: {exit code {code} | signal {signal} | unknown (876 did not start this process)}
- Duration: {duration}
- Last activity: {lastActivityText} ({lastActivityTime}) | none recorded

## Changes
{diffStat | No changes in the working tree since the worker started.}
Changes that existed before the worker started are excluded.

## Scope
- Inside scope: {inScopeCount} paths
- Outside scopePaths: {paths | none}
- Forbidden paths changed: {paths | none}
[if shared tree: Other workers were active in the same working tree, so some of these changes may be theirs.]

## Output (last lines, secrets redacted)
{tail | No output was captured (876 did not start this process).}

## Checks
No checks were observed by 876. Treat every test, build or lint result as unverified until you run it.

## Next action
{nextAction}
```

`{nextAction}`:

| Situation                         | Text                                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| quota or usage limit              | `Wait until {resetTime} for this route, or delegate the same Brief without a target to use the next healthy route.`                                                 |
| not logged in                     | `Log {harness} in again for this profile, then re-delegate the same Brief.`                                                                                         |
| never connected / startup failure | `Fix the environment ({detail}) and re-delegate the same Brief.`                                                                                                    |
| stopped at maxRuntimeMs           | `Re-delegate the same Brief with a continuationNote naming what is left; raise maxRuntimeMs if the work needs longer.`                                              |
| cancelled                         | `The worker was cancelled. Re-delegate the same Brief if the work is still wanted.`                                                                                 |
| crash                             | `The worker crashed ({signal}). Review the partial changes, then re-delegate the same Brief with a continuationNote.`                                               |
| exited with changes, no report    | `Review the diff above, then accept it after your own verification, finish it yourself, or re-delegate the same Brief with a continuationNote naming what is left.` |
| exited without changes            | `Nothing was changed. Re-delegate the same Brief, on another route or with a clearer Brief.`                                                                        |
| ended while the daemon was down   | `876 could not observe the end of this worker. Inspect the working tree, then re-delegate the same Brief with a continuationNote.`                                  |

### Hook (worker's SessionEnd without a report and without the daemon)

Title: `Recovery report (synthetic): session ended without a report`
Body:

```
This report was written by 876 because the worker's session ended without one. It records what 876 observed; it is not the worker's account.

## Exit
- Cause: unknown (the session ended; 876 did not watch the process)

## Changes
{diffStat of the working tree | No changes in the working tree.}
This includes any changes that existed before the worker started.

## Checks
No checks were observed by 876. Treat every test, build or lint result as unverified until you run it.

## Next action
Review the diff, then accept it after your own verification, finish it yourself, or re-delegate the same Brief with a continuationNote naming what is left.
```

### Server (reconciliation: process lost or terminal without a report)

Title: `Recovery report (synthetic): {process lost | worker ended without a report}`
Body:

```
This report was written by 876 because the worker ended without filing one. It records what 876 observed; it is not the worker's account.

## Exit
- Cause: {No process heartbeat for 10 minutes; 876 marked the worker lost. | The worker's process ended ({causeText}) and no report followed.}

## Changes
No diff is available on the server. Inspect the worker's working tree.

## Checks
No checks were observed by 876.

## Next action
Inspect the working tree, then accept the changes after your own verification, finish them yourself, or re-delegate the same Brief with a continuationNote naming what is left.
```

## 7. Daemon warnings shown to agents (Phase 04/05)

- Shared tree, at launch: `Another worker is active in {cwd}. Workers in one tree see each other's changes; give them disjoint scopePaths or separate trees.`
- Delegation token renewal failed: `876 could not renew this worker's credentials; it keeps running, but its 876 updates may stop. Check delegation_status.`

## 8. Additions from the Phase 04 review

- Next action, usage limit with no known reset time: `Wait for this route's quota to reset, or delegate the same Brief without a target to use the next healthy route.`
- Cause text for a permission failure: `permission denied`; next action: `The worker was denied access ({detail}). Grant the access or change the Brief, then re-delegate the same Brief.`
