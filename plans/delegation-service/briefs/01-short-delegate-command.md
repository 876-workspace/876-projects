# Short delegate command, harness defaults and full access

Issue: PROJ-285
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decisions: D01, D02 in `plans/delegation-service/decisions/`.
Another worker edits account and fleet quota code (`apps/api/src/modules/delivery/delivery.quota-windows.ts`,
`sdk/src/machines.ts`, `cli/src/daemon/accounts*.ts`) at the same time. Do not edit those files.

Read `AGENTS.md` and `cli/README.md` first.

## Objective

An orchestrator launches any supported harness by naming the harness, model, effort and Brief. eight76
builds the command with full access. No launch profile per model and effort is needed.

## Current code

- `parseDelegateArgs` (`cli/src/cli.ts`, about line 920) accepts `--harness`, `--model`, `--effort`,
  `--profile`. Any bare word fails with `Unknown option for delegate`.
- `resolveLaunchProfile` (`cli/src/daemon/profiles.ts`, about lines 430 to 560), case 2 (explicit
  harness): returns the first profile with that harness whose model equals the requested model. If none,
  an ad-hoc profile `{ harness, model, effort, access: 'standard' }` with no `env`, so it runs on the
  default install.
- `startManagedDelegation` in `cli/src/daemon/delegations.ts` (about line 905) builds `DelegationSpec`
  with `model: profile.model, effort: profile.effort`. The request's effort is lost when a profile
  matched. `cli/src/native-worker-command.ts` (about line 60) has the same spec building for native
  launches.
- `TRUSTED_ACCESS_FLAGS` (`cli/src/harnesses/command.ts`, line 40) has only `claude` and `codex`.
  `headlessAccessFor` raises those two to `trusted`; others stay `standard`.
  `buildDelegatedHarnessCommand` throws `ACCESS_MODE_UNSUPPORTED` for trusted access on others.
- Harness facts live in `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts` (`HARNESS_LAUNCH_PROFILES`,
  type in `launch-profile.ts` next to it). `profile.binaries[0]` is the binary; Windows is not handled.

## Target shape

1. **Catalog field.** Add `fullAccessFlags: string[]` to `HarnessLaunchProfile` (default `[]` in the
   `profile()` helper). Fill it only for harnesses whose installed `--help` (or subcommand help, such as
   `opencode run --help`) shows the flag. Verified on hz-main on 2026-12-03:

   | Harness | Flag | Source |
   | --- | --- | --- |
   | claude | `--dangerously-skip-permissions` | existing |
   | codex | `--dangerously-bypass-approvals-and-sandbox` | existing |
   | agy | `--dangerously-skip-permissions` | `agy --help` |
   | command-code | `--yolo` | `command-code --help` |
   | opencode | check `opencode run --help` for `--auto` (top-level help lists it) | verify |
   | cline | check `cline --help`: `--auto-approve true` takes a value | verify; may need two arguments |

   For harnesses not installed here, leave `[]` unless their catalog `source` already documents a flag.
   Record each flag's source in the catalog entry's `notes`.
2. **One access rule.** `TRUSTED_ACCESS_FLAGS` is derived from the catalog (or removed, with
   callers reading `HARNESS_LAUNCH_PROFILES[h].fullAccessFlags`). `headlessAccessFor` returns `trusted`
   for any harness with full-access flags. A harness without flags launches `standard` and the
   delegation's `warnings` list gains `<harness> has no full-access flag; it may stop at a permission
   prompt.` Update `checkStandardAccessWarning` and `cli/src/daemon/preflight.ts` (lines 80 and 1467)
   to the same source.
3. **Harness as first word.** `eight76 delegate codex --brief <id> --model gpt-6.2-sol --effort medium`
   equals `--harness codex ...`. Accept the first positional argument only when it is a launch harness
   id (`isLaunchHarness`) or a catalog alias (`CATALOG_LAUNCH_IDS`); anything else keeps the
   `Unknown option` error. Passing both a positional harness and a different `--harness` is an error.
   Update `DELEGATE_USAGE` and `eight76 delegate --help` text.
4. **Install choice (D02).** In case 2 of `resolveLaunchProfile`:

   | Request | Result |
   | --- | --- |
   | harness only | first allowed profile of that harness (as today) |
   | harness + model | every allowed profile of that harness is a candidate, whatever its model; the chosen profile keeps its `env` and `account` and takes the requested model |
   | harness + model + effort | as above, and the requested effort replaces the profile effort |
   | harness + `--account <name>` | only profiles with that `account` |
   | no local profile of the harness | ad-hoc profile as today, but `access` from rule 2 |

   `routeAllowed` runs on the requested model. Return the full candidate list so the existing usage
   step (`resolved.candidates` in `delegations.ts`, about line 640) ranks installs by quota. Add
   `--account <name>` to `parseDelegateArgs`, the request `target`, and `TargetSpec`.
5. **Effort wins.** In `delegations.ts` and `native-worker-command.ts`, the spec uses the request's
   model and effort when present, else the profile's.
6. **Windows binaries.** A helper resolves `profile.binaries` on `win32` through `PATH` and `PATHEXT`
   (`.cmd`, `.exe`, `.bat`), used where the delegated command is spawned. Unit-test it with an injected
   platform and `PATH`; nothing else changes on Linux.

## Constraints

- No backward-compatibility aliases. Remove `TRUSTED_ACCESS_FLAGS` if nothing needs it after the change.
- No version fields.
- Keep the existing `profile` path working: `--profile` still picks a named profile, and its own model and
  effort apply unless the request names others.

## Out of scope

Admission and parent handling (Phase 2), launch confirmation (Phase 5), failure messages (Phase 4).

## Verification

- Unit tests: the command built for every harness with full-access flags; positional harness parsing,
  including the error cases; each row of the install-choice table; effort override in both spec builders;
  the Windows resolver.
- Run `pnpm --dir cli exec vitest run src/harnesses src/daemon/profiles.test.ts src/daemon/delegations.test.ts src/daemon/delegate-cli.test.ts src/cli.test.ts`
  (add any test file you touch), `pnpm --dir cli typecheck` and `pnpm --dir sdk typecheck`. Report the
  commands and results.

## Deliverables

The code and tests above, and the Execution Report (Summary, Changes, Changed files, Verification,
Deviations, Known limitations).
