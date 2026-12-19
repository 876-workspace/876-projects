# Gateway usage in fleet views and launch advice

## Outcome
`eight76 fleet status`, `eight76 usage` and launch usage advice show the gateway account with daily used of limit, reset time, pass remaining and reset date, and the plan label; a spent daily window marks the account out until the reset.

## Target
- Find where OpenRouter `usd` rows are formatted for `fleet status` and `usage` (grep `openrouter`, `unit === 'usd'`, `formatUsage` in `cli/src`). Make `usd` rows print as `$0.04 of $1.00 today, resets 00:02 UTC` and `$4.96 of $5.00 pass left, resets 2027-01-19`. Reuse the existing formatter; extend it only for the `credits` window.
- Check that an `exhausted` daily row makes the existing availability logic report the account as out with `resetsAt`, the same as a Codex limit. Fix it if it does not, without special-casing the gateway.
- If the live account usage pages (web) render rows by `unit`, check that `usd` rows show; change UI only if they show nothing at all, and report what you saw.

## Tests
Formatter tests for both rows, availability test for an exhausted daily row.

## Checks
Scoped vitest for the touched test files, cli tsc, then run `eight76 usage` with the built CLI (`pnpm --dir cli build` in the worktree, then `node cli/dist/index.js usage`) and paste the gateway lines into your report.
