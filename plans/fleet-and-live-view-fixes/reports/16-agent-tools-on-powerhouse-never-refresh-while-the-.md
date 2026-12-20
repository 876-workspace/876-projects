# Agent tools on powerhouse never refresh while the main checkout is on a branch: report

Issue: PROJ-1099. Branch: `fix/proj-1099-agent-tools-on-powerhouse-neve`. Pull request: https://github.com/876-workspace/876-projects/pull/519 (into `main`).

## Summary

The refresh now works in the daemon's own tools checkout (`~/wt/agent-tools-main` by default), creating it from the shared checkout as a detached worktree when missing. It builds origin/main, or the commit `EIGHT76_LOCAL_TOOLS_PIN` names. Notices are deduplicated per subject, so the catalog notice is logged once. The refresh also says once when the installed launcher runs another checkout. The stale-build warning names the running build's checkout and points at reinstalling from the tools checkout when one is built.

## Changed files

- `cli/src/local-tools-paths.ts` (new: `localToolsRepo`, `localToolsSource`, `localToolsPin`)
- `cli/src/daemon/local-tools-refresh.ts` (`source`, `pin`, `launcher`, `launcherRepo`, notices per subject, detached checkout handling)
- `cli/src/daemon/index.ts`, `cli/src/daemon/commands.ts` (wiring and imports)
- `cli/src/build-currency.ts`, `cli/src/bin.ts` (stale warning)
- `cli/src/daemon/local-tools-refresh.test.ts`, `cli/src/build-currency.test.ts`

## Checks

| Command | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/local-tools-refresh.test.ts src/build-currency.test.ts` | 20 passed |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/commands.test.ts` | 1 failed, same on `main` |
| `pnpm --filter @876/agent-runtime typecheck` | passed |
| `pnpm check:architecture` | passed |

## Deviations

- The pin is an environment setting (`EIGHT76_LOCAL_TOOLS_PIN`), not a stored config field.

## Left undone

- Reinstalling the launcher from the tools checkout stays a manual `install.sh` run; the daemon names the command.
- Configuring the catalog project on powerhouse is a machine setting.
