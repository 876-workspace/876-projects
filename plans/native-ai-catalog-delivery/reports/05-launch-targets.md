# Launch target resolution

## Summary

Partial implementation. The new resolver is not connected to launches. Existing launches still use profiles; do not run the import without `--dry-run` until the launch path is switched.

## Changes

Added install settings to account entries, a pure launch target resolver, an import function and command, and the harness effort-in-model flag. The import keeps existing instance settings and uses temporary homes in tests. No daemon startup migration was enabled because current launches still read profiles.

## Changed files

- `cli/src/daemon/accounts.ts`, `accounts-command.ts`, `import-profiles.ts`, `import-profiles.test.ts`, `launch-target.ts`, `launch-target.test.ts`
- `sdk/src/ai-catalog/seed/harnesses/launch-profile.ts`, `launch-profiles.ts`

## Import dry-run output

```text
agy2-argon -> agy2: model=gemini-4-argon-high effort=(none)
agy3-argon -> agy3: model=gemini-4-argon-high effort=(none)
agy1-hydrogen -> agy: model=gemini-4-hydrogen-xhigh effort=(none)
claude2-sonnet -> claude2: model=claude-sonnet-5-5 effort=medium
claude-sonnet -> claude: model=claude-sonnet-5-5 effort=medium
agy2-neon -> agy2: model=gemini-4-neon-high effort=(none)
agy3-neon -> agy3: model=gemini-4-neon-high effort=(none)
claude2-opus-low -> claude2: model=claude-opus-5-5 effort=low
claude2-opus-medium -> claude2: model=claude-opus-5-5 effort=medium
claude-opus-medium -> claude: model=claude-opus-5-5 effort=medium
codex-sol -> codex: model=gpt-6.2-sol effort=medium
claude2-orchestrator -> claude2: model=claude-opus-5-5 effort=low
agy2-sonnet -> agy2: model=claude-sonnet-5-5-medium effort=(none)
agy3-sonnet -> agy3: model=claude-sonnet-5-5-medium effort=(none)
agy2-neon-xhigh -> agy2: model=gemini-4-neon-xhigh effort=(none)
agy3-neon-xhigh -> agy3: model=gemini-4-neon-xhigh effort=(none)
agy2-hydrogen -> agy2: model=gemini-4-hydrogen-xhigh effort=(none)
claude-sonnet-high -> claude: model=claude-sonnet-5-5 effort=high
agy3-sonnet-high -> agy3: model=claude-sonnet-5-5-high effort=(none)
codex-sol-high -> codex: model=gpt-6.2-sol effort=high
claude2-sonnet-high -> claude2: model=claude-sonnet-5-5 effort=high
claude3-sonnet-medium -> claude3: model=claude-sonnet-5-5 effort=medium
codex-luna -> codex: model=gpt-6-luna effort=medium
codex-luna-high -> codex: model=gpt-6-luna effort=high
claude3-sonnet-low -> claude3: model=claude-sonnet-5-5 effort=low
codex-luna-low -> codex: model=gpt-6-luna effort=low
claude3-sonnet-high -> claude3: model=claude-sonnet-5-5 effort=high
agy3-neon-medium -> agy3: model=gemini-4-neon-medium effort=(none)
agy3-sonnet-medium -> agy3: model=claude-sonnet-5-5-medium effort=(none)
agy4-hydrogen -> agy4: model=gemini-4-hydrogen-xhigh effort=(none)
codex-terra-high -> codex: model=gpt-6.1-terra effort=high
```

## Resolution examples

These describe intended inputs; end-to-end resolution is not yet connected or verified.

| Input | Status |
| --- | --- |
| `--model gpt-6.1-terra --effort high` | Caller integration pending |
| `--model gemini-4-neon --effort high --account agy3` | Resolver unit test covers equivalent input; caller integration pending |
| `--model claude-sonnet-5-5 --effort high --account claude2` | Caller integration pending |
| `--model unknown-model-x` | Resolver unit test covers warning and fallback; caller integration pending |
| `--harness codex` | Resolver unit test covers policy default; caller integration pending |

## Verification

| Command | Result | Observation |
| --- | --- | --- |
| `git log --oneline origin/main -5 -- cli/src/daemon` and `git diff --name-only bd3dfa2ce origin/main -- cli/src/daemon/{profiles,delegations,preflight,accounts}.ts` | No changes to the four named files since the branch point. | Observed |
| `eight76 heavy --class check -- pnpm --dir cli typecheck` | Passed before the final resolver-only policy edit. | Observed |
| `eight76 heavy --class check -- pnpm --filter @876/projects typecheck` | Failed: Node heap exhausted at 2 GB, exit 134. | Observed |
| `eight76 heavy --class check -- pnpm --dir cli exec vitest run src/daemon/launch-target.test.ts src/daemon/import-profiles.test.ts --maxWorkers=1` | 7 tests passed after the final resolver-only policy edit. | Observed |
| `eight76 heavy --class check -- pnpm --dir cli exec vitest run src/daemon/launch-target.test.ts src/daemon/delegations src/daemon/preflight src/daemon/offline-launch src/daemon/accounts --maxWorkers=1` | With session environment variables cleared, 121 passed and one existing delegation test failed expecting three access warnings. | Observed |
| `NODE_OPTIONS=--conditions=projects-source pnpm --dir cli exec tsx src/bin.ts accounts import-profiles --dry-run` | Exit 0; output above. | Observed |
| `agy --help 2>&1 | grep -i effort` | `--effort Reasoning effort for the current CLI session (low|medium|high|xhigh|max)` | Observed |

## Deviations

The resolver and import have not been integrated into the launch path. `docs.check` reported six open module, overview and feature requirements; documentation remains for the delivery owner, since this work is incomplete and spans phases.

## Known limitations

The resolver needs review and additional cases, including policy denial and unsupported effort. Connect all callers, preserve account quota ranking and provenance, remove the old refusals, implement the daemon startup import, update caller tests, and rerun checks. Do not execute the import against the real home until all launch callers no longer depend on profiles.
