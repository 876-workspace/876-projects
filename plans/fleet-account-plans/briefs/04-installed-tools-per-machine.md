# Report installed coding tools per machine

Issue: PROJ-704 · Plan: Fleet account plans, machines and installed tools, Phase 4 · Worker: Gemini Neon high

## Objective

Each machine reports which coding tools are installed, with version and path, and the server returns them in fleet output.

Where you work: main checkout `/root/projects/876-projects`, branch `fix/ai-catalogue-current-data`. The tree is shared with other workers: never run `git checkout/switch/stash/reset/clean/commit`, and change only the files this Brief names (plus their tests). Read `plans/fleet-account-plans/plan.md` and its decisions first.

## Current code

- `cli/src/daemon/machine-monitor.ts:185-230` `publish`: facts are `machineFacts(homeDir)` plus T3 fields (`t3Version`) with a signature so they publish only on change. Follow that pattern.
- Machine facts type `MachineFacts` (grep in `cli/src` and `sdk/src/machines.ts`); server stores `facts` JSON on the machine.
- Harness keys: `sdk/src/ai-catalog/seed/harnesses/*.ts`.

## Target

- New `cli/src/daemon/installed-tools.ts`:

```ts
export type InstalledTool = { harnessKey: string; binary: string; path: string; version: string | null }
export async function probeInstalledTools(env: NodeJS.ProcessEnv): Promise<InstalledTool[]>
```

Probe on PATH (no shell): `claude`→claude-code, `codex`→codex, `agy`→antigravity, `gemini`→gemini-cli, `opencode`→opencode, `cline`→cline, `grok`→grok, `t3`→t3-code, `cursor-agent`→cursor, `copilot`→github-copilot, `amp`→amp, `aider`→aider, `hermes`→hermes. Version: run `<bin> --version` with a 3 s timeout via `execFile`, first line, first `\d+(\.\d+)+` match, else null. Map binaries to the catalogue harness keys used in the seed (check the seed; adjust names to match).
- Cache the probe for 1 hour; publish `facts.installedTools` only when the sorted list changes (signature like T3's).
- SDK/API machine facts type gains `installedTools?: InstalledTool[]`; fleet status JSON includes it per machine.
- `eight76 fleet status` prints one line per machine: `tools: claude 2.1.x, codex 0.x, agy, opencode, cline`.

## Tests

`installed-tools.test.ts` with injected PATH lookup and execFile fakes (found with version, found without version, timeout, not found). machine-monitor test that facts include tools and publish only on change.

## Done when

`cd cli && pnpm vitest run src/daemon` passes.
