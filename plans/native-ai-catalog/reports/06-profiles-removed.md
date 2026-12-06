# Launch profiles removed, tests updated

## Summary

The tests that still imported the deleted `cli/src/daemon/profiles.ts` or its types now use install entries in the `accounts.json` shape (`cli/src/daemon/test-installs.ts` writes them) and the new `InstallRoute` and `route` names. The routing schema test (`profilesByRole` rejected), the `--route` parsing tests and a new `delegate --profile x` unknown-option test are in place. `cli/README.md` already documented installs and needed no change.

Two source defects surfaced and were fixed:

- `cli/src/daemon/delegations.ts`: an inner `const route` shadowed the install route in the quota-suspension path (`ReferenceError: Cannot access 'route' before initialization`). Renamed to `scopeKey`.
- `cli/src/daemon/keepalive-command.ts`: still passed `profiles: { ... account.profile }` to `collectUsageSnapshot`; now `routes: { ... account.route }`.
- Also: `cli/src/daemon/eligibility.ts` message says `Route X may not work` (was `Profile X`), and the dead `--profile is no longer used` warning in `cli/src/native-worker-command.ts` (it tested `target.route`) was removed.

## Changed files

- New: `cli/src/daemon/test-installs.ts` (test helper that writes installs).
- Tests: `preflight`, `launch-target`, `usage-preflight`, `usage-agy-buckets`, `usage-snapshot`, `usage-preflight-command`, `run-command`, `accounts`, `accounts-command`, `root-sandbox`, `delegate-cli`, `delegations`, `daemon.integration`, `eligibility`, `engine`, `keepalive`, `keepalive-command`, `native-worker-command`, `runtimes/t3`, `__tests__/fleet-acceptance.usage.integration`, `__tests__/incident-replay.integration` (all under `cli/src`), and `mcp/src/delegate-tools.test.ts`.
- Source: `delegations.ts`, `keepalive-command.ts`, `eligibility.ts`, `native-worker-command.ts` as listed above.
- Deleted tests: the "ignores a profile and emits its warning" case in `launch-target.test.ts`, the effort-refusal-for-a-profile case in `run-command.test.ts`, the `profiles add` rootSandbox case in `root-sandbox.test.ts`, and the `raised to trusted` log assertion in `delegations.test.ts` (that log line does not exist in HEAD either).

## Verification

Run by file with `--maxWorkers=1`; no typecheck was run.

| File | Passed | Failed |
| --- | --- | --- |
| preflight, launch-target, usage-agy-buckets, usage-preflight, usage-snapshot, usage-preflight-command | 31, 12, 6, 14, 14, 6 | 0 |
| run-command, accounts, accounts-command, root-sandbox, eligibility, native-worker-command | 43, 10, 9, 6, 8, 1 | 0 |
| delegate-cli, runtimes/t3, keepalive, keepalive-command, import-profiles | 39, 12, 33, 4, 1 | 0 |
| fleet-acceptance.usage.integration | 7 | 0 |
| delegations | 43 | 0 |
| mcp delegate-tools, sdk route-health, apps/api agent-configuration | 22, 6, 7 | 0 |
| incident-replay.integration | 13 | 2 |
| daemon.integration | 14 | 3 |

Full `cli` run: 1963 passed, 19 failed (the failures below plus unrelated ones).

## Left over

- `incident-replay` test 10 (quota startup retry): the first attempt's quota is recorded but no second startup attempt appears; the install-based fixture (account env `TEST_ACCOUNT` picks the quota script) does not reproduce the old retry. Needs a look at whether startup retry still fires for installs sharing a harness.
- `incident-replay` test 19 and `daemon.integration` worker-limit tests (3): do not touch profiles; fail in this environment.
- Unrelated failures seen in the full run: `charter-block`, `doctor` charter block, `delegation` PreToolUse matcher, `hook-lineage` recovery report, `engine-board` and `engine` (memory pressure wording and queued cancel), `fleet-board` (no local daemon), `fleet-acceptance.live` L2.
- `sdk/src/preferences/*`, `errors/*`, `seed/harnesses/launch-profiles.ts`, `import-profiles.ts` left as the Brief says.
