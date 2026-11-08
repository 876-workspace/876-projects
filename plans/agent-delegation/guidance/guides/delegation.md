# Guide `projects/delegation` — Delegating work (new)

Installs into: a new `seed.ts` `guides` entry: slug `projects/delegation`, name "Delegating work", kind `guide`, enforcement `optional`.
Summary: "Two ways to delegate, how children identify themselves, how to watch them through notices, how to retry on the same Brief, and how to review the result."
Seed `changeSummary`: "Add the delegation guide".

---

# Delegating work

876 records every agent you hand work to, however you start it. You choose how to launch; 876 makes sure the work is tracked, watched, and never lost.

## Two ways to delegate

|                                             | `delegate` (876 launches)                                          | Native launch (you launch)                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Use when                                    | You want 876 to pick the model, start the worker and look after it | You prefer your harness's own subagents, another CLI, or T3 Code                                                       |
| How                                         | `delegate({ brief, role, target? })` or `delegate({ task })`       | Any command or tool: `codex exec`, `claude -p`, `agy`, `opencode run`, a Claude Code subagent, T3 Code `delegate_task` |
| Brief                                       | Reused, or created from `task`                                     | Create it first with `briefs_create`; put `876 brief: <id>` in the prompt                                              |
| Identity                                    | Set by 876                                                         | Automatic from Claude Code; elsewhere set `PROJECTS_BRIEF_ID` and `PROJECTS_PARENT_SESSION`                            |
| Process watched                             | Yes, and stopped by `delegation_cancel` or `maxRuntimeMs`          | Yes when the 876 daemon runs; you stop it where it runs                                                                |
| Recovery report when the worker leaves none | Yes                                                                | Yes                                                                                                                    |

Both ways produce the same records: a Brief, a child Execution linked to you, its process status, its reports and notices to you.

## Organize first (encouraged, never required)

Delegated work is easiest to review when it sits in 876: Issues with acceptance criteria, a Goal that groups them, a Plan that says what changes and how it is proven, Decisions for binding choices, and a Run whose Steps are the phases. A good Brief states the objective, the Issues, code to reuse, binding Decisions, contracts, `scopePaths`, `forbiddenPaths`, steps, verification, and the docs the worker must publish. Workers receive only the Brief id; everything they need must be in the Brief or reachable from it.

## Delegating with `delegate`

```
delegate({
  brief: "<Brief id>",          // or task: "<full description>" and 876 writes the Brief
  role: "implementer",          // researcher, reviewer, verifier, planner, documenter
  target: { profile: "<name>" },// optional; or { harness, model, effort }
  cwd: "<working directory>",   // defaults to yours
  continuationNote: "<for a retry: done, left, avoid>",
  mode: "async"                 // or "wait" (timeoutMs, max 30 minutes; a timeout never cancels)
})
```

Before any model runs, 876 checks that the harness is installed and logged in, the model id exists, the working directory exists and has its dependencies installed, and the 876 MCP server starts there. A failure comes back as an error naming what to fix; nothing was launched and no usage was spent.

Without a `target`, 876 takes the first healthy route in the organization's routing order for the role. A route (harness, account, model) that hit a quota or login failure is suspended until its reset time and skipped. With an explicit `target` on a suspended route you get `projects/route-suspended` with the reset time and the next healthy profile; 876 does not switch silently. If a worker without an explicit target fails on its route, 876 retries once on the next healthy route, on the same Brief.

The result has the same shape as T3 Code's `delegate_task`: `taskId` (the child Execution id), `status`, `workState`, `summary`, `latestTerminal*`, `hasPendingQuestion` and, in wait mode, `waitTimedOut`.

If the 876 daemon cannot be reached, nothing is launched; the result contains a ready-to-run command that carries the Brief, so you can start the worker yourself.

## Launching natively

1. Create or pick the Brief.
2. Put `876 brief: <Brief id>` in the prompt and tell the worker to call `brief_context` first and to finish with `execution_report_submit` and `session_end`.
3. From Claude Code, nothing else is needed: every Bash command already carries your identity in `PROJECTS_PARENT_SESSION`. From other harnesses or scripts, set `PROJECTS_BRIEF_ID=<Brief id>` and `PROJECTS_PARENT_SESSION=<your Execution id>` in the worker's environment.
4. In T3 Code, use T3's own `delegate_task`; T3 owns the process, and the worker joins the Brief through `brief_context`.

A worker joins in this order: a launcher's identity, the inherited parent context, its process ancestry on the same machine, or the Brief it names in `brief_context`. One of these is enough.

## Watching children

Notices arrive without asking, in your next tool result and, in Claude Code, at the start and end of your turns:

| Notice                     | Meaning                                                        | What to do                                                     |
| -------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------- |
| connected                  | The worker is running with 876                                 | Nothing                                                        |
| not connected              | The worker has not reached 876 after the startup window        | Check `delegation_status`; it may be working without 876 tools |
| finished / exited          | The process ended, with outcome and report                     | Review the report and the diff                                 |
| lost                       | No process heartbeat for 10 minutes                            | Inspect the tree; re-delegate the same Brief                   |
| report                     | The worker filed a report                                      | Review it                                                      |
| question                   | The worker requests access                                     | Grant with `access_grant` or decline                           |
| scope                      | The worker changed files outside its scope                     | Review those files before accepting; nothing was reverted      |
| route suspended / restored | A model route hit a quota or login failure, or is usable again | Do not use it before the reset; delegate without a target      |

Trust notices and `delegation_status` over your memory of what you launched. Before you say a worker is running, finished or failed, check. To wait, call `delegation_wait` (one child or any child) or run `eight76 wait --any` in the background so your harness wakes you when it exits. Never poll process lists, scrape `ps`/`pgrep`, or read worker logs.

## Three statuses

| Status      | Values                                                                | Written by                                                             |
| ----------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Process     | starting, connected, running, exited, startup_failed, lost, cancelled | Whoever owns the process (876 daemon, T3 Code, the worker's own hooks) |
| Work result | none, partial, final                                                  | The worker's report, or a recovery report                              |
| Review      | not reviewed, accepted, rejected                                      | You or the user                                                        |

A process that exited cleanly is not finished work, and a final report is not accepted work until you review it.

## Recovery reports

When a worker ends without a report, 876 writes one titled "Recovery report (synthetic)". It lists the exit cause, the changed paths compared with the tree before the worker started (earlier changes excluded), the scope check, the last activity and a suggested next action. It never claims a check passed. Use it to decide: accept the diff after your own verification, finish the work yourself, or re-delegate.

## Retrying

Retry on the same Brief: `delegate({ brief, continuationNote })`, where the note says what is done, what is left and what to avoid. The new worker sees earlier attempts and their reports in `brief_context` and continues from the existing changes. Create a new Brief only when the assignment itself changes. Do not retry a route before its reset time, and do not repeat an identical launch after a non-transient failure; fix the cause first.

## Reviewing and accepting

Read the report, read the diff, and run the verification yourself. Out-of-scope changes need an explicit decision: keep, move into another Brief, or revert them yourself. Workers never commit; you own commits, branches, pushes and merges. Record Verification with each check as command, result, and observed, not-run or could-not-run-here. Never report a delegation done while a child is unfinished.

## Parallel work

Workers that share a working tree see each other's changes, so give them disjoint `scopePaths` or separate trees. 876 waits for free memory before starting a worker on a small machine and warns when several workers share a tree.

## Stopping a worker

`delegation_cancel` stops a worker that 876 launched. A worker you launched yourself, or one T3 Code runs, must be stopped where it runs; then check `delegation_status`.
