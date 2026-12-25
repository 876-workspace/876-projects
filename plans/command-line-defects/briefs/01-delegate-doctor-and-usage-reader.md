# Delegate options, doctor and usage reader

Issues: PROJ-1172, PROJ-1236, PROJ-1241 · Report: `plans/command-line-defects/reports/01-delegate-doctor-and-usage-reader.md`

## Objective

Each defect is reproduced by a failing test, then repaired at its cause.

## Requirements

- [ ] **PROJ-1172.** `eight76 delegate` parses `--wait`, `--timeout` and `--install` (`cli/src/cli.ts`, about lines 980 to 1045), then ignores them. `cli/README.md` says what each does. With `--wait` the command returns when the worker ends, or when `--timeout` milliseconds pass, using the code behind `eight76 wait`. Its exit code says whether the worker completed. If an option has no working code to call, remove it from the parser, the usage text and the README instead, and say so.
- [ ] **PROJ-1236.** `eight76 doctor` reports a stale `mcp build` after a rebuild, because it reads another checkout. It must check the checkout the installed command runs from.
- [ ] **PROJ-1241.** `claude -p /usage --output-format json` has no `Current session` or `Current week` line when the account's subscription has ended. The reader calls this `no rows parsed`, retries every 15 minutes and keeps showing the old figure.

| Report | Reading |
| --- | --- |
| Has limit lines | As today |
| Valid report without limit lines | "The provider reported no limits". The old figure is no longer shown as current |
| Not a usage report | A failed read, as today |

## Constraints

- Follow `AGENTS.md`. Change nothing else. `cli/src/daemon/launch-recipe.ts` and `launch-target.ts` belong to another worker: leave them alone.
- Don't run `claude`, and don't start a worker to test this. Use fakes.
- Don't commit, push or start other agents.

## Verification

- The test files you changed or added, and their neighbours in the same folder
- `cd cli && pnpm typecheck`

## Deliverables

The uncommitted change and the report, with one row per defect: cause, repair and test.
