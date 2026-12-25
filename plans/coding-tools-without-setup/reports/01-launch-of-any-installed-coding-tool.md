# Launch of any installed coding tool

## Summary

An installed coding tool starts by name through `eight76`. One check, `chooseLaunchModel`, reads the catalog and the tool's own model list. The catalog supplies a match and aliases. It does not refuse a launch. A model neither the catalog nor the named tool lists is passed to the tool unchanged, with one warning that lists the models the tool reports.

## How it works now

A person names a tool, such as `Grok`, `grok build`, `Claude Code`, `cursor-agent`, or `Copilot`, and may name a model. `launchHarnessId` maps that name to one tool. `chooseLaunchModel` then applies the table in the Brief: a catalog match or alias is used as before, a model only the tool lists is used quietly, and a model neither side lists is passed through with one warning. With no model, the tool starts on its own default and no model flag is sent. With no tool, a model that one installed tool lists selects that tool; a model none of them lists is refused, and the message names the installed tools.

The same check runs for `eight76 run`, a launch recipe, and an offline launch. The recipe runs it twice and keeps the first decision to omit the model flag. A missing binary is refused with the tool name, the binaries, and the profile source. A tool that reports signed out is refused with its sign-in command. The 876 MCP server is registered in the tool's own home config when that entry is missing. A launch profile that names a secret in `env` still launches, using only harness, model, effort, and account, and the warning names the variable.

## Changes

- Named tool, model in the catalog or an alias: the catalog model, as before.
- Named tool, model only on the tool's list: that model, with no warning.
- Named tool, model in neither list, or retired in the catalog: the model as typed, with one warning that lists what the tool reports.
- Named tool, no model: no model flag. The recorded default is kept when the tool's list marks one.
- No tool, model in the catalog: the catalog match, preferring an installed tool.
- No tool, model on exactly one installed tool's list: that tool.
- No tool, model in neither: refuse, and name the installed tools to choose from with `--harness`.
- `isValidModelToken`, policy denial, `policyEligibility`, and full-access checks stay.
- `buildLaunchRecipe` runs the check twice. The second call keeps the first call's decision to omit the model flag.
- `launchHarnessId` accepts a launch id, catalog key, catalog harness name, or binary name, in any case, with spaces, underscores, or hyphens (`Grok`, `grok build`, `Claude Code`, `cursor-agent`, `Copilot`). An unknown name returns undefined. A name claimed by two harnesses returns undefined. A test covers the whole table.
- A tool missing from `PATH` is refused with its name, the binaries looked for, and the profile source link.
- A tool whose own check says signed out is refused with that tool's sign-in command. A tool with no such check still starts.
- The launch path does not tell the person to run an accounts command.
- `--account <name>` accepts the tool's own name when that tool is installed and no account is saved. A detected Claude directory launches on first use with the root sandbox of its siblings.
- Before launch, `ensureInstallMcpTools` registers the 876 MCP server when the profile has an MCP entry and the server is missing, including a home-directory install. Existing file contents stay. Failure warns and does not refuse. A project's own `.mcp.json`, including one in the working directory, is not written.
- `readLegacyLaunchProfile` returns only harness, model, effort, and account. A secret named in `env` produces a warning that names the variable and never its value. `importProfiles` still refuses, because it would copy the value.
- A `bullets` parser reads `grok models` (source: https://docs.x.ai/build/cli/reference). The sample returns `grok-4.7` (default), `grok-4.7-build-fast`, `grok-4.6`, and `grok-4.5`. `You` and `Default` are not models. No other list probe was added.
- `eight76 models --harness <name>` lists the catalog's models and the tool's models, and says which came from the tool.
- The `grok-build` seed has those four models. Efforts are low, medium, high, and xhigh, except `grok-4.5`, which has no xhigh. The default effort is high.

## Changed files

- `cli/src/model-catalog.ts`, `cli/src/model-catalog.test.ts`
- `cli/src/harness.ts`, `cli/src/harness.test.ts` (new)
- `cli/src/models-command.ts`, `cli/src/models-command.test.ts`
- `cli/src/daemon/launch-recipe.ts`, `cli/src/daemon/launch-recipe-builder.test.ts`
- `cli/src/daemon/launch-target.ts`, `cli/src/daemon/new-install-setup.test.ts`
- `cli/src/daemon/preflight.ts`, `cli/src/daemon/preflight.test.ts`
- `cli/src/daemon/offline-launch.ts`, `cli/src/daemon/offline-launch.test.ts`
- `cli/src/daemon/run-command.ts`, `cli/src/daemon/import-profiles.ts`, `cli/src/daemon/install-env-file.test.ts`
- `cli/src/cli.ts`, `cli/src/harnesses/command.ts`, `cli/src/native-worker-command.ts`
- `mcp/src/delegate-tools.ts`
- `sdk/src/ai-catalog/seed/harnesses/launch-profile.ts`, `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts`
- `sdk/src/ai-catalog/seed/harness-models.ts`, `sdk/src/ai-catalog/seed/seed.test.ts`
- `plans/coding-tools-without-setup/reports/01-launch-of-any-installed-coding-tool.md`

`cli/src/daemon/accounts.ts` and `cli/src/daemon/accounts-command.ts` are in the Brief and were left unchanged. The tool-name account and the root-sandbox sibling case already resolve in `launch-target.ts`, and the launch message that used to mention an accounts command is in `cli.ts`.

The delegated claim listed eight files and said nothing was excluded. The Brief also names the launch, preflight, offline, run, profile, and test files above. Those were edited so the one check is actually on the launch path.

## Verification

Each command was run in this execution. `PATH` included `/root/.local/share/fnm/node-versions/v22.23.2/installation/bin` (node v22.23.2, pnpm v11.3.0).

- `pnpm install --frozen-lockfile --prefer-offline` — observed: exit 0, already up to date. Run earlier in this execution. Not repeated after the code was finished.
- `pnpm --filter @876/agent-runtime exec vitest run --maxWorkers=4` on the CLI test files listed below — observed: exit 1. 16 files passed, 1 failed. 349 passed, 5 failed. The 5 failures are the pre-existing `eight76 delegate --access standard` cases in `offline-launch.test.ts`.
- `pnpm --filter @876/projects exec vitest run --maxWorkers=4 src/ai-catalog/seed/seed.test.ts` — observed: exit 0. 18 passed.
- `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=4 src/delegate-tools.test.ts src/parent-session-resolution.test.ts` — observed: exit 0. 26 passed.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/agent-runtime typecheck` (`tsc --noEmit`) — observed: exit 0. Vitest ran only after typecheck succeeded.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects typecheck` — observed: exit 0.
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp typecheck` — observed: exit 0.
- `pnpm exec eslint` on the changed source files — observed: exit 0. 0 errors, 4 warnings. The warnings are unused locals in `cli.ts` (`probeDelegationOutage`, `_admittedStatus`) and `launch-target.ts` (`instanceId`, `rawModelIdentifier`). They were already present and were left in place.
- `pnpm exec prettier --write` on files edited while fixing tests — observed: exit 0.

The CLI vitest command above included these files, and that run is the one marked observed: harness.test.ts, model-catalog.test.ts, models-command.test.ts, native-worker-command.test.ts, harnesses/command.test.ts, daemon/import-profiles.test.ts, daemon/install-env-file.test.ts, daemon/launch-recipe-builder.test.ts, daemon/launch-recipe.test.ts, daemon/launch-target.test.ts, daemon/new-install-setup.test.ts, daemon/offline-launch.test.ts, daemon/preflight.test.ts, daemon/run-command.test.ts, daemon/delegate-cli.test.ts, daemon/delegate-recipe.test.ts, daemon/delegation-access.test.ts.

The five failing tests, observed in that same run, all call eight76 delegate with --access standard:

- does not start an offline delegate whose predecessors cannot be checked
- launches delegate on 402 and syncs once the parent is supplied
- records the signal when waiting for a killed worker
- syncs a delegate with a parent hint on daemon startup
- does not launch either command when the reachable API rejects the parent

Observed error: `Launch recipes require full worker access.` (`kind: invalid-config`). That check is in `commandRecipeInner` and is on HEAD. Non-dry-run `delegate` already routes to `commandRecipe`. This work did not change that route or that check. `eight76 run --access standard` still launches offline; those tests in the same file passed, including the headless Codex case and the worker-access cases.

New tests, observed passing in model-catalog.test.ts, harness.test.ts, and seed.test.ts, cover every model-check row, including a made-up Grok model and a tool whose model is absent from the catalog. The name test covers the examples and asserts no name is claimed twice.

## Deviations and known limitations

- When the catalog request throws and a tool and a model were both named, the model is passed through with no warning and the tool list is not probed. An unread catalog is not described as missing the model, and the launch does not wait on the probe. When the catalog answers, the tool list is read and the warning or refusal follows the table. Offline launch reads the cache and does not fetch; an empty cache is a readable empty catalog, so the table still applies.
- The server was not edited. `apps/api/src/modules/delivery/delivery.execution-service.ts` (comment around line 753) already says catalogue attribution never blocks creation: unknown models and harnesses resolve to null and observations. Guidance can warn `MODEL_UNRESOLVED` for an unknown model. That warning is not a launch refusal.
- `cli/src/daemon/usage-command.ts` still mentions `eight76 accounts detect` for a usage lookup. That command is outside this Brief. The launch path does not say that.
- `docs.check` on the changed paths, project `prj_f4f272425dce430a897ec4d3ba6520fc`: the three informational module requirements are recorded as no-impact. The three contract overview requirements (`overview:cli/@876/agent-runtime`, `overview:mcp/@876/projects-mcp`, `overview:sdk/@876/projects`) stay open. No-impact was rejected for them. The `docs.write` workflow is not in the workflow list (`docs.check` and `docs.draft` are). These packages already exist; this Brief did not add one. Publishing those overviews is left open.
- A catalog that is unreachable does not produce the "Launching it as typed" warning. A reachable catalog does.
- No commit, push, branch switch, stash, or reset was made.

## Follow-up actions

- The five `eight76 delegate --access standard` offline tests still expect the old offline fallback. The full-access check stays, as the Brief requires. A later change can point those tests at the current refusal, or give standard-access delegate its own offline path, without weakening the check.
- Publish the three package overview pages (`overview:cli/@876/agent-runtime`, `overview:mcp/@876/projects-mcp`, `overview:sdk/@876/projects`) when a docs write workflow is available. Informational module requirements are already recorded as no-impact.
- Phase 2 of the plan, the Grok usage reader, is the next Brief.
