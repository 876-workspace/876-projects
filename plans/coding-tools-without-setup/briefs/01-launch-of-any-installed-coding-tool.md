# Launch of any installed coding tool

## Objective

A coding tool that is installed and signed in starts by name through `eight76`, with no registration, catalog entry or account mapping.

## Scope

- `cli/src/model-catalog.ts`, `cli/src/harness.ts`, `cli/src/models-command.ts`
- `cli/src/daemon/launch-recipe.ts`, `launch-target.ts`, `preflight.ts`, `offline-launch.ts`, `run-command.ts`, `import-profiles.ts`, `accounts.ts`, `accounts-command.ts`
- `cli/src/cli.ts` where it resolves the model and profile
- `mcp/src/delegate-tools.ts` if it repeats a check
- `sdk/src/ai-catalog/seed/harnesses/launch-profile.ts`, `launch-profiles.ts`, `sdk/src/ai-catalog/seed/harness-models.ts`
- The tests beside these files

Read `../plan.md` and `../decisions/D01-model-authority.md` first.

## Requirements

### 1. The model check

Write one function and use it in `resolveRecipeModel`, `resolveLaunchModel` and the offline launch, so the rule exists once. It reads the catalog and the tool's own list (`resolveHarnessModels`).

| Tool named | Model named | Result |
| --- | --- | --- |
| Yes | In the catalog, or an alias | The catalog's model, as today |
| Yes | Only in the tool's own list | That model, no warning |
| Yes | In neither, or retired in the catalog | The model as typed, with one warning that lists the models the tool reports |
| Yes | None | No model flag; the tool uses its default. Record the default when its list marks one, else no model |
| No | In the catalog | As today, preferring an installed tool |
| No | Not in the catalog, in one installed tool's list | That tool |
| No | In neither | Refuse, naming the installed tools to choose from |

`isValidModelToken` still guards the text. Policy denials, `policyEligibility` and full-access checks stay. If the server refuses an execution only because the catalog lacks its model or tool, fix that too and list the file in the report.

`buildLaunchRecipe` calls the check twice; the second call must accept what the first one returned.

### 2. Names

`launchHarnessId` accepts a launch id, a catalog key, a catalog harness name or a binary name, in any case, with spaces, underscores or hyphens: `Grok`, `grok build`, `Claude Code`, `cursor-agent`, `Copilot`. An unknown name returns undefined, as today. No two harnesses may claim one name; add a test over the whole table.

### 3. Tools not installed or signed out

- Not on `PATH`: refuse with the tool's name, the binaries looked for and the profile's `source` link.
- Signed out: refuse when the tool's own check says so, with its sign-in command. A tool with no such check starts, and its own error is reported.
- Never tell the person to run an `accounts` command.

`--account <name>` accepts the tool's own name when it is installed with no saved account. Confirm with a test that a detected Claude directory launches on first use with the root sandbox of its siblings (PROJ-1106).

### 4. The 876 tools in the worker

Before a launch, register the 876 MCP server in the tool's own config when its profile has an `mcp` entry and the server is missing. Use `ensureInstallMcpTools`; extend it past `CLAUDE_CONFIG_DIR` and `CODEX_HOME` to installs in the home directory. Keep what the file already holds. A failure warns and never refuses. Never write a project's own files.

### 5. Launch profiles

`readLegacyLaunchProfile` returns only harness, model, effort and account, so a secret in `env` is never used. Return the profile with a warning that names the variable, never its value (PROJ-1125). `importProfiles` keeps refusing, because it would copy the value.

### 6. Model lists

Add a `bullets` parser and use it for Grok (`grok models`). Real output:

```
You are logged in with grok.com.

Default model: grok-4.7

Available models:
  * grok-4.7 (default)
  - grok-4.7-build-fast
  - grok-4.6
  - grok-4.5
```

It returns the four models and marks `grok-4.7` as the default; `You` and `Default` are not models. Add a probe for another tool only when its documentation or its installed `--help` shows a list command; name the source.

`eight76 models --harness <name>` lists the tool's own models with the catalog's, and says which came from the tool.

Seed `grok-build` with the same four models. Efforts: low, medium, high and xhigh, except `grok-4.5`, which has no xhigh; the default is high. Follow how `cursorBinding` and the seed tests treat a model key the catalog lacks.

## Constraints

- One rule in one place; delete what it replaces. No compatibility paths or version fields.
- Never open a token file. Never print a secret.
- Do not commit, push, stash, switch branches or start agents.
- Do not touch `/root/.876`, `/root/.grok` or another worktree. Tests use a temporary home directory and fake binaries.

## Out of scope

- Reading Grok's usage (the next Brief).
- Installing a tool.

## Verification

- `export PATH=$PATH:/root/.local/share/fnm/node-versions/v22.23.2/installation/bin`, then `pnpm install --frozen-lockfile --prefer-offline` once.
- `vitest run --maxWorkers=4` on every test file you change and on the existing tests of every file you change, in `cli`, `mcp` and `sdk`. Run the packages at the same time.
- `tsc --noEmit` in `cli`, `sdk` and `mcp`, with `NODE_OPTIONS=--max-old-space-size=4096`.
- New tests cover every row of the tables above, including a made-up model on Grok and a tool with no catalog models at all.

## Deliverables

The code, the tests and `plans/coding-tools-without-setup/reports/01-launch-of-any-installed-coding-tool.md` with Summary, Changes, Changed files, Verification (each command and its observed result), Deviations and Known limitations.
