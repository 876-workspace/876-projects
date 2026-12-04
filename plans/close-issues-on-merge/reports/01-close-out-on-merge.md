# Close-out on merge report

Issue: PROJ-323. Nothing committed.

## Requirements

1. CLI merge evidence: done (`cli/src/run-finalize-merge.ts`, `cli/src/run-finalize.ts`).
2. `--run` optional with `--pr`: done (`cli/src/cli.ts`, `run-finalize.ts`).
3. API acceptance and reconcile precedence, evidence source recorded: done (`delivery.run-finalize.ts`, `sdk/src/types.ts`).
4. Issues closed on merge (Run, phase, PR-named keys), step `issues`: done (`delivery.run-closeout.ts`, `.repository.ts`).
5. Goals completed, step `goals`: done (`delivery.status-cascade` test added).
6. Head-branch worktrees and branch removal: done (`run-finalize-merge.ts`, `run-finalize.ts`).
7. Sessions ended (`endOpenRunSessions`, `endRunExecutions`): done.
8. Rule text in seed and `.agents/rules/projects/delivery-lifecycle.md`: done.
9. Wrapper node lookup: done.

## Checks

- `pnpm --dir cli exec vitest run src/run-finalize`: 38 passed.
- API vitest `delivery.run-finalize` and `delivery.status-cascade`: 64 passed.
- `pnpm --dir sdk exec vitest run src/guidance`: 104 passed.
- `pnpm --dir cli typecheck`: exit 0. `pnpm --dir sdk typecheck`: exit 0.
- API typecheck: exit 134 (OOM) at 4 GB; at 8 GB exit 2 with 257 errors, none in the touched files (run-closeout, run-finalize, execution-sweep, status-cascade); the errors are in unrelated files, likely a stale sdk build.
- `bash -n` on both wrappers: ok.

## Not done

- `eight76 heavy` wrapper not used (ran directly). Wrapper run under `PATH=/usr/bin:/bin` not demonstrated (no cli build; a throwaway-stub run was denied).
