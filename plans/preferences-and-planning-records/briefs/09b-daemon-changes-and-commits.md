# Phase 9b: Daemon posts each Execution's changes; `eight76 commits record`

Size: S. Worker: Gemini (agy2). Parent: `briefs/09-attribution-and-run-naming.md`, sections "Daemon" and "CLI". Depends on 09a (accepted).

## Goal

Whenever a watched or launched agent process exits inside a git tree, the daemon records the files it changed in 876. The orchestrator can record each commit with one command. Proven by the CLI tests below.

## Context

- `cli/src/daemon/engine.ts`, `finalize(entry)` (~595–700): computes `changes` with `changesSince(entry.baseline)` and enqueues outbox operations with `outbox.enqueue(<idempotency key>, executionId, { kind, body })`. Read the whole method.
- `cli/src/daemon/baseline.ts`: `Baseline = { root, head, dirty }`; the private `git(cwd, args)` helper; `GIT_TIMEOUT_MS`.
- `cli/src/daemon/outbox.ts`: the operation union (~9): `bind | runtime-update | report | end-session`.
- `cli/src/daemon/api.ts` `deliver(op)` (~106): maps kind → `DAEMON_ENDPOINTS.*`.
- `sdk/src/agent-daemon/http-api.ts` `DAEMON_ENDPOINTS` (~38).
- `cli/src/cli.ts`: groups are dispatched around lines 800–890 (`if (group === 'delegate') …`). The CLI talks to the API with the stored credential; see how `delegate` or `resume` builds its client (for example `resolveDelegationApi(homeDir)` in `cli/src/daemon/delegations.ts`, which returns `{ organizationId, projects }`).
- SDK resource from 09a: `projects.delivery.attribution.recordCommit(org, runId, body)`.
- Text: `guidance/runtime-text.md` §11 (`eight76 commits record` lines).

## Scope

You may change only: `cli/src/daemon/engine.ts` (`finalize` only), `cli/src/daemon/baseline.ts` (one exported helper), `cli/src/daemon/outbox.ts` (union), `cli/src/daemon/api.ts` (`deliver`), `sdk/src/agent-daemon/http-api.ts` (one endpoint), `cli/src/commits.ts` (new), `cli/src/cli.ts` (dispatch and help line), `cli/README.md` (one command section), and tests next to them.

## Steps

1. `baseline.ts`: export `async function remoteUrl(root: string): Promise<string | null>`, which runs `git remote get-url origin` through the existing `git` helper, trims the output, and returns `null` on error.
2. `outbox.ts`: add `| { kind: 'changes'; body: object }` to the union.
3. `http-api.ts`: add `changes: (executionId: string) => \`/delivery/executions/${encodeURIComponent(executionId)}/changes\`` to `DAEMON_ENDPOINTS`.
4. `api.ts` `deliver`: map `op.kind === 'changes'` to `DAEMON_ENDPOINTS.changes(op.executionId)`. Restructure the nested ternary into a small `switch` on `op.kind` that returns the path. Keep the behaviour for the other kinds identical.
5. `engine.ts` `finalize`: after `changes` is computed and inside `if (executionId)`, before the report block, enqueue:

```ts
      if (changes && entry.baseline) {
        await outbox.enqueue(`changes:${executionId}`, executionId, {
          kind: 'changes',
          body: {
            ...(await remoteUrl(entry.baseline.root).then((url) => (url ? { remoteUrl: url } : {}))),
            baseRevision: entry.baseline.head,
            truncated: changes.paths.length > 2000,
            paths: changes.paths.slice(0, 2000).map((path) => ({ path, status: 'modified' })),
          },
        })
      }
```

   (Status is always `modified`: the baseline diff does not distinguish adds, deletes or renames. Record this in the report.)
6. `cli/src/commits.ts`: export `async function recordCommitCommand(args: string[], deps: { cwd: string; api: DelegationApi | null; print: (line: string) => void; git?: (args: string[]) => Promise<string> }): Promise<number>`.
   - Parse `[sha] --run <runId>`; `--run` is required. Without it, print `Usage: eight76 commits record [<sha>] --run <runId>` and return 2.
   - Run `git show --name-status --format=%H%n%P%n%ct --no-renames <sha|HEAD>`:
     - line 1 = sha;
     - line 2 = parent shas (take the first);
     - line 3 = commit time;
     - then name-status lines `M\tpath`, `A\tpath`, `D\tpath`, mapped to `modified`, `added`, `deleted`.
   - Also run `git remote get-url origin` (optional).
   - Call `api.projects.delivery.attribution.recordCommit(api.organizationId, runId, { sha, parentSha, committedAt, remoteUrl, paths })`.
   - Print the exact §11 line, and return 0 on success, 1 on failure. With no stored credentials (`api` null), print `Could not record commit {shortSha}: not logged in to 876 Projects` and return 1. This line is agent-facing; add it to §11.
7. `cli.ts`: `if (group === 'commits')`, with subcommand `record` → `recordCommitCommand(rest, { cwd: process.cwd(), api: await resolveDelegationApi(homeDir), print: console.log })`. Add one help line following the existing help format: `commits record [<sha>] --run <runId>   Record a commit's files for attribution`.
8. `cli/README.md`: add a short `eight76 commits record` section with the usage line and one sentence ("Records the files a commit touched, so 876 can show which agent changed them.").

## Tests to write

1. `finalize` with a baseline and changes enqueues one `changes` op with the capped paths. It does so even when the worker report exists, and enqueues nothing without a baseline. Follow the existing engine test harness in `cli/src/daemon/*.test.ts` and `__tests__`.
2. `deliver` sends `changes` to `/delivery/executions/<id>/changes`, and the other kinds are unchanged.
3. `recordCommitCommand`: parses fake `git show` output into the right body (fake `git`), prints the exact success line, handles missing `--run` (2), no credentials (1) and an API error (1).

## Done when

- `pnpm --filter @876/agent-runtime exec vitest run <touched daemon and commits tests>` passes. Observed.
- `pnpm --filter @876/projects exec vitest run src/agent-daemon` passes. Observed.
- CLI typecheck (shared rules §4) is clean, or could not run here.

## Not in this brief

MCP tool and Run titles (09c).

## Report

`plans/preferences-and-planning-records/reports/09b-daemon-changes-and-commits-report.md`.
