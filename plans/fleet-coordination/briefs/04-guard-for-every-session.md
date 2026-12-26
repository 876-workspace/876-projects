# Guard for every agent session

## Objective

Heavy commands of each agent pass the guard, whatever tool, account or launch path it has. What passes by is found by the scanner.

## Scope

Read D02, D06 and the research first.

- `cli/src/daemon/engine.ts` near line 2844, `cli/src/daemon/launch-recipe.ts` (`buildLaunchRecipe`), `cli/src/daemon/offline-launch.ts`, `cli/src/native-worker-command.ts`, `cli/src/daemon/resume-launch.ts`
- `cli/src/daemon/guard-bin.ts`, `cli/src/guard/entry.sh`, `cli/src/guard/runner.ts`
- `cli/src/integration/hook-run.ts` and `setup.ts`, for the session start of Claude Code
- `cli/src/integration/doctor.ts`

## Requirements

### 1. One function for launches

```ts
/** Puts the guard first on the path of an agent. The environment stays as it is when the guard is turned off for it. */
export function withGuard(env: Record<string, string>, binDir: string | null): Record<string, string>
```

Use it in every place that builds the environment of a worker. Remove the copy in `engine.ts`. The links are always there; whether a command waits is decided when it runs, so a change of the switch needs no new launch.

### 2. The fast exit

`entry.sh` runs for each `pnpm`, `node` tool and compiler call. With the mode `off` it must cost no more than a file read:

- The daemon writes the mode as one word to `~/.876/guard-bin/.mode` with each change.
- `entry.sh` runs the real tool at once when the file is missing or says `off`, before anything else.
- Keep the script POSIX, and keep its search for the real tool.

### 3. Sessions that a person starts

- Claude Code: the session start hook can write variables for later shell commands to the file named by `CLAUDE_ENV_FILE`. Read the current documentation of that feature first. If it works as described, write the path with the guard first, once. If it does not, leave these sessions to the scanner and say so in the report.
- Codex, Antigravity, OpenCode, Grok and Cursor: use a documented setting of the tool when it has one. Do not change a person's shell files.
- `eight76 doctor` reports for each installed tool: `guarded`, or `watched by the scanner`.

### 4. Commands inside scripts

`pnpm` puts `node_modules/.bin` first, so `tsc` inside a script does not meet the guard. The outer command does (`pnpm typecheck`, `pnpm --filter x typecheck`, `pnpm exec tsc`). Check these against `signatures.json` and add what is missing:

- `pnpm --filter <name> <script>` and `pnpm --dir <path> <script>` for `typecheck`, `test`, `test:*`, `build`, `build:*` and `check`
- `pnpm -r` and `pnpm recursive`
- `npx opennextjs-cloudflare build`, `wrangler deploy` as `deploy`, and `prisma migrate deploy` as `migrate`
- `node <path>/typescript/bin/tsc` for the scanner, which sees the real arguments

One heavy command counts once: a child of a command that runs under the guard is not entered again (`EIGHT76_HEAVY_ACTIVE`).

### 5. Small commands

A test run that names one to three test files, and `eslint` with named files, are not heavy. Add the condition `few-files` to the signatures, beside `repo-wide`.

## Constraints

- With `EIGHT76_GUARD=off` nothing of this applies to the command.
- Never write to a repository or to a shell profile.

## Out of scope

Windows.

## Verification

- A test for each launch path that the guard is first on the path once.
- A test of `entry.sh` with a missing file, `off` and `on`. It must not start Node for `off`.
- Tests of the new signatures, with the exact command lines above.
- The typecheck of `cli`, and the tests of `guard`, `launch-recipe`, `offline-launch` and `setup`.

## Deliverables

The code, a changeset, and `reports/04-guard-for-every-session.md`.
