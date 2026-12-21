# Codex sign-in shared across machines gets revoked

## Summary

Continued the interrupted implementation for PROJ-1119. Codex setup now tells operators to sign in separately on each machine. Doctor checks linked auth files and compares modification times against the existing fleet credential inventory. A revoked Codex refresh token is recorded with the machine label and recovery command, and the fleet quota text prints the warning once per affected account regardless of how many usage windows it has.

## How it works now

`eight76 setup --harness codex` prints separate device sign-in instructions. `eight76 doctor` reports suspected shared credentials. When Codex reports a revoked refresh token, existing route health recording stores the machine name and recovery command for fleet status.

## Changed files

- `cli/README.md` and `cli/src/integration/commands.ts` — device sign-in guidance.
- `cli/src/integration/doctor.ts` and `cli/src/integration/doctor.test.ts` — auth file metadata comparison, shared-file warnings, unavailable fleet handling and setup coverage.
- `cli/src/daemon/account-refusal.ts` and `cli/src/daemon/account-refusal.test.ts` — classify and format a revoked refresh token with the machine name and recovery action.
- `cli/src/daemon/launch/exit.ts` and `cli/src/daemon/usage-command.ts` — store the machine-specific refusal in the existing route health record.
- `sdk/src/machines.ts` and `sdk/src/machines.test.ts` — emit one warning in the fleet quota check-in when an account has multiple usage windows.

## Verification

| Check | Result |
| --- | --- |
| `git show origin/plan/fleet-and-live-view-fixes:plans/fleet-and-live-view-fixes/briefs/35-codex-sign-in-shared-across-machines-gets-revoked.md` | Observed, passed. Brief content read. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/account-refusal.test.ts src/integration/doctor.test.ts src/daemon/classify.test.ts` | Observed, passed, 59 tests. |
| `pnpm --filter @876/projects exec vitest run src/machines.test.ts` | Observed, passed, 30 tests. |
| `env -u CODEX_HOME -u PROJECTS_API_URL -u PROJECTS_DAEMON_DIR pnpm --filter @876/agent-runtime exec vitest run src/integration/integration.test.ts -t 'doctor'` | Observed, passed, two tests (89 skipped). |
| `pnpm --filter @876/agent-runtime typecheck` | Observed, passed. |
| `pnpm --filter @876/projects typecheck` | Observed, passed on initial and repeat runs. |
| `pnpm check:architecture` | Observed, passed. |
| `git diff --check` | Observed, passed. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/account-refusal.test.ts src/integration/doctor.test.ts src/integration/integration.test.ts src/daemon/classify.test.ts` | Observed, failed, 140 passed and seven failed. Six hook identity assertions expect no identityNativeRef. One doctor assertion inherited the live environment and passed on isolated rerun. |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/account-refusal.test.ts src/integration/doctor.test.ts src/daemon/classify.test.ts src/daemon/usage-preflight-command.test.ts src/daemon/account-launch-feedback.test.ts` | Observed, failed, 66 passed, four failed, one skipped. All three targeted test files passed. Failures concern existing usage snapshot formatting, recovery publication and quota reader calls. |
| `docs.check` dry run | Observed, previewed without writing Projects records. |

## Known limitations

- The doctor uses filesystem links and fleet file modification times. An auth file copied with a changed timestamp, or stored in an unreported custom directory, may evade this heuristic. Matching timestamps indicate possible copying, and there is no cryptographic token equality check. No token content is read by this check.
- Auth route health remains account-scoped on this branch. PROJ-1096 is required for the healthy Account Instance on another machine to remain independently eligible after a refusal. A live two-machine test was not run.
- Broader existing test failures are outside the changed refusal handling and setup path. Their baseline status was not independently verified. They still need resolution before a merge can be considered fully verified.
- The 876 context returned the assignment and execution ID but denied project/run detail to the delegated credential. Native harness todo tooling was unavailable. No Issues, Goals, or plans were changed.

## Follow-up actions

Verify independent machine eligibility after PROJ-1096 lands, and resolve or confirm the baseline failures from the broader integration and usage tests. If exact copied-token identification is needed, extend the credential inventory under the established credential privacy contract.
