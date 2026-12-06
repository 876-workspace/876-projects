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

## Continuation

Partial implementation: the native worker command now resolves the supplied account and model through the launch target resolver and warns when `--profile` is supplied. The resolver also recognizes an effort-suffixed local model when selecting a harness from a separate model and effort. Tests cover that case, unsupported effort, policy denial, and the native command's account and effort. The native command does not yet load catalog bindings, local model lists or routing policy; a request without a model can therefore return no command.

Changed files: `cli/src/daemon/launch-target.ts`, `cli/src/daemon/launch-target.test.ts`, `cli/src/native-worker-command.ts`, and `cli/src/native-worker-command.test.ts`.

| Check | Result | Observation |
| --- | --- | --- |
| `NODE_OPTIONS=--max-old-space-size=3072 node node_modules/typescript/bin/tsc --noEmit -p .` from `cli/` | Exit 0. | Observed |
| `pnpm exec vitest run src/daemon/launch-target.test.ts src/daemon/import-profiles.test.ts src/native-worker-command.test.ts --maxWorkers=1` from `cli/` | 3 files, 10 tests passed. | Observed |
| `NODE_OPTIONS=--conditions=projects-source pnpm exec tsx src/bin.ts accounts import-profiles --dry-run` from `cli/` | Exit 0; output matches the import dry-run above. | Observed |
| `agy --help 2>&1 \| rg -i effort` | `--effort Reasoning effort for the current CLI session (low|medium|high|xhigh|max)` | Observed |
| `git diff --name-only bd3dfa2ce origin/main -- cli/src/daemon/{profiles,delegations,preflight,accounts}.ts` | No changes. | Observed |
| Remaining requested caller test suites and resolution table | Not run; caller integration remains incomplete. | Not run |

`docs.check` reported open module, overview and feature documentation requirements; these span the delivery and remain for its owner. The first shell commands ran before setting the two required database environment variables; subsequent commands set both to the invalid local URL.

The daemon, offline launch, preflight, run command, usage ranking, provenance and startup import remain to be migrated. Existing launch paths still depend on profiles, so do not run the real import. The resolution table above remains unverified end to end.

## Part 2

### Changes

Added `no-install` to the profile resolution error code union. `effort-unsupported` was already present. The SDK seam and delegation integration remain incomplete: the Brief asks the `resolve`-only catalog resolver to supply model-to-harness bindings, but its attribution response has no bindings. The SDK exposes those through a separate `harnessModels` method. The routing policy schema also has no `routesByRole` field. The Brief instructs workers to stop the affected step when code contradicts the assignment; the interface and policy need to be reconciled before implementation.

### Changed files

- `cli/src/daemon/profiles.ts`
- `plans/native-ai-catalog-delivery/reports/05-launch-targets.md`

### Verification

Commands ran from `cli/` with both database URLs set to the invalid local URL and dependency verification disabled.

| Check | Result | Observation |
| --- | --- | --- |
| `pnpm exec vitest run src/daemon/launch-target.test.ts --maxWorkers=1` | 8 passed. | Observed |
| `pnpm exec vitest run src/daemon/delegations.test.ts --maxWorkers=1` | 7 passed, 36 failed, mostly with `daemon did not start` under the inherited session environment. | Observed |
| `env -i HOME="$HOME" PATH="$PATH" PROJECTS_DATABASE_URL="$PROJECTS_DATABASE_URL" PROJECTS_DIRECT_DATABASE_URL="$PROJECTS_DIRECT_DATABASE_URL" PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/delegations.test.ts --maxWorkers=1` | 42 passed, 1 failed. The trusted access warning assertion is the existing failure identified in the earlier report. | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 node node_modules/typescript/bin/tsc --noEmit -p .` | Exit 0. | Observed |
| `docs.check` on `cli/src/daemon/profiles.ts` | The runtime-neutral type change was marked no-impact for module and feature pages. The CLI overview contract remains open for the delivery owner. | Observed |

The first file-reading shell command ran before setting the required database environment variables; later commands set them. No native todo tool was available; the session plan was recorded through `projects_session update`.

### Follow-up actions

Resolve the catalog and routing contract mismatch, implement the SDK seam and delegation call, add the requested tests, and rerun verification. Offline launch remains assigned to the next Brief. The CLI overview documentation remains open.

### Part 2 continuation

#### Changes

Added the SDK launch resolver using local account instances, harness model lists and catalog family lookups. It converts routes to the existing profile-shaped result, maps resolver errors, and carries warnings into delegated startup. Added focused tests for the requested selection, warning and error cases. The error codes were already present in the working tree.

#### Changed files

- `cli/src/daemon/launch-target.ts`
- `cli/src/daemon/launch-target.test.ts`
- `cli/src/daemon/delegations.ts`
- `plans/native-ai-catalog-delivery/reports/05-launch-targets.md`

#### Verification

Both database URLs were set to the invalid local URL for these checks, and dependency verification was disabled. The initial file-reading commands ran before the Brief's database URL constraint was available.

| Check | Result | Observation |
| --- | --- | --- |
| `pnpm exec vitest run src/daemon/launch-target.test.ts --maxWorkers=1` from `cli/` | 13 passed. | Observed |
| `pnpm exec vitest run src/daemon/delegations.test.ts --maxWorkers=1` from `cli/` | 4 passed, 39 failed; inherited `PROJECTS_DAEMON_DIR` caused daemon lock collisions. | Observed |
| `env -u PROJECTS_DAEMON_DIR pnpm exec vitest run src/daemon/delegations.test.ts --maxWorkers=1` from `cli/` | 6 passed, 37 failed. Existing profile fixtures and named-profile assertions no longer describe the requested routing. The known single baseline failure cannot be distinguished reliably amid these failures. | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 node node_modules/typescript/bin/tsc --noEmit -p .` from `cli/` | Exit 0. | Observed |
| `docs.check` on the changed code paths | CLI overview contract remains open for the delivery owner; existing feature and module no-impact findings were inherited from the earlier partial attempt and do not describe this integration. | Observed |

#### Remaining work

Update and verify the delegation fixtures and assertions. Several tests assert named profile labels or fallback to a different model from a second profile; the requested seam ignores profile names and returns candidate installs for a single selected model. The Brief limits test updates and prohibits weakening other assertions, so these behavioral expectations need reconciliation. Offline launch belongs to the next Brief. The shared CLI overview and delivery documentation remain with the orchestrator. No native todo tool was available; the session plan was recorded through `projects_session update`.

### Delegation tests

Converted all 13 profile fixture writes present in this checkout to account installation fixtures. The 43-test baseline had 6 passing and 37 failing; the final run had 42 passing and the known trusted-access warning assertion failing. No test was removed.

The startup retry, route suspension, live quota and authentication retry, preference fallback and candidate eligibility tests now use two installations of the same model. Their quota trigger distinguishes the first installation rather than using a different model. Named targets in the credential forwarding, effort override, unknown model, rejection, eligibility, signed-out account, goal policy, T3, sandbox, stream, environment, queue, live capture, worktree, observer and trusted-access tests now specify the model and account so they select the same installation. Labels use the installation, model and optional effort. The unknown-model warning assertion remains in place. The live retry test allows the daemon event wait to finish before its client timeout.

| Check | Result | Observation |
| --- | --- | --- |
| `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/delegations.test.ts --maxWorkers=1` from `cli/` | 42 passed, 1 failed. The remaining failure is the known trusted-access warning count. | Observed |
| Same command after each fixture conversion pass | Each intermediate run had 6 passed, 37 failed, before targets and assertions were converted. | Observed |
| Same command with `-t 'watches a live'` | 2 passed, 41 skipped. | Observed |
| `NODE_OPTIONS=--max-old-space-size=3072 PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec tsc --noEmit -p .` from `cli/` | Process killed by SIGKILL; no typecheck result. | Observed |
| `git diff --check -- cli/src/daemon/delegations.test.ts` | Passed. | Observed |
| `docs.check` on the test and report | No open requirements returned. | Observed |

No native todo tool was available; the session plan was recorded through `projects_session update`. The 876 context returned the assignment and session but denied the separate project and Run sections.

### Launch from installs, part 3

Offline launch now resolves local installs and harness model lists through the shared route mapping, retains quota selection and preflight, and emits unknown-model warnings. Preflight no longer rejects or filters candidates based on the removed account-config requirement. Daemon startup imports profiles when no installs exist; the startup test uses a temporary home.

The provenance step is blocked: `delegations.ts` has no `launchProvenance` or helper to reuse as the Brief states. The seven existing CLI offline integration failures need investigation; they return API connectivity or quota errors before reaching offline launch. Phase 6 paths still read profiles, so the startup migration's rename needs coordinated review before release. No native todo tool was available; the session plan was recorded through `projects_session update`.

| Check (from `cli/`) | Result | Observation |
| --- | --- | --- |
| `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/offline-launch.test.ts src/daemon/launch-target.test.ts --maxWorkers=1` | 19 passed, 7 failed; the two new cases passed and seven existing CLI integration cases failed before offline launch. | Observed |
| `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/offline-launch.test.ts --maxWorkers=1 -t 'launches an unknown model'` | 1 passed, 11 skipped. | Observed |
| `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/preflight.test.ts --maxWorkers=1` | 31 passed. | Observed |
| `git diff --check` from repository root | Passed. | Observed |
| Typecheck | Not run, as directed. | Not run |

`docs.check` found the shared CLI overview contract open for the delivery owner. Its inherited no-impact findings refer to an earlier type-only change and do not describe this runtime change; delivery documentation needs reconciliation.

#### Continuation verification

Reviewed the existing diff and retained the three partial implementation passes. The provenance step remains blocked by the Brief's instruction to reuse a helper in `delegations.ts`: no such helper or `launchProvenance` field exists there. The delegation provenance object is instead constructed in `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts`, outside this Brief's edit scope. Offline and run-command provenance remain unfinished.

The requested startup import calls `importProfiles`, which renames `profiles.json` to `profiles.json.migrated`. The out-of-scope usage and keepalive paths still read `profiles.json`; coordinate this migration with Phase 6 before release.

| Check | Result | Observation |
| --- | --- | --- |
| `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/offline-launch.test.ts --maxWorkers=1` from `cli/` | 6 passed, 7 failed before reaching offline launch, including API 402 and connectivity errors. | Observed |
| `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/preflight.test.ts --maxWorkers=1` from `cli/` | 31 passed. | Observed |
| `env -u PROJECTS_DAEMON_DIR PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/daemon/offline-launch.test.ts src/daemon/launch-target.test.ts --maxWorkers=1 -t 'imports profiles into installs|launches an unknown model'` from `cli/` | 2 passed, 24 skipped. | Observed |
| `git diff --check` from the repository root | Passed before this report update. | Observed |
| Typecheck | Not run, as directed. | Not run |

`docs.check` again found the shared CLI overview contract open. The inherited no-impact reasons do not describe these runtime changes; the orchestrator owns the cross-worker documentation.
