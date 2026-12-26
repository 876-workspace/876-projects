# Usage corrections before the release

## Objective

Usage of a session that runs during the release counts once, pull requests can name their Issues, and the documentation unit tests match the current page rules.

## Scope

Three separate corrections, found in the review of Phases 1 to 11. Work in `/root/wt/ai-usage-accounting`, which holds all eleven phases and main.

- `apps/api/src/modules/delivery/delivery.usage-selection.ts` and a test for it
- `apps/api/src/modules/delivery/delivery.usage-records.integration.test.ts`
- `scripts/check-pr-policy.mjs`, `scripts/check-pr-policy.test.mjs`, `AGENTS.md`, `.agents/skills/git-workflow/references/procedure.md`, `.github/pull_request_template.md`
- `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts`

Read decisions D02 and D08 first.

## Requirements

### Records of the earlier reader

The migration `20261225230000_usage_records_by_request` keeps old records under keys such as:

| Tool | Old key after the migration | New key |
| --- | --- | --- |
| Claude Code | `legacy:history-scan:claude:<session>:<message>:<request>` | `claude:<request>` |
| Codex | `legacy:history-scan:codex:<session>:<n>` | `codex:<response>`, or `codex:<root>:<total>:<input>:<output>` |

Nothing merges the two. The new reader reads the whole file from its start, so a session that is still running after the release has every earlier request twice. Only a finished rescan (`removeUnseen` in `delivery.usage-records.ts`) removes the old records.

`selectObservations` decides which records count. It already leaves out a self-report when an execution has another source. Extend it:

- A record whose key starts with `LEGACY_KEY_PREFIX` does not count when the same execution has a record that is not old, has the source `transcript`, and has a `nativeSessionId` that stands in the old key between two colons (`:<session>:`). `removeUnseen` uses the same rule in SQL.
- Everything else stays as it is. An old record of another session in the same execution still counts. Telemetry alone does not replace old records, because it holds only the requests since the launch.
- Do not delete records here. The rescan does that.

Check every caller of `selectObservations`, so that the completeness, the daily rows, the execution totals and the agents of a session follow from the same selection. `older-reader` then disappears for an execution whose old records no longer count.

| Records of one execution | Counts |
| --- | --- |
| Old records of session A | Old |
| Old records of A, new transcript records of A | New only |
| Old records of A, new transcript records of B | Both |
| Old records of A, telemetry of A | Both |

### Issue keys in pull requests

Port the rule of the 876 repository, `scripts/check-pr-policy.mjs` in `/root/projects/876` at `origin/main` (`git -C /root/projects/876 show origin/main:scripts/check-pr-policy.mjs`), with its tests:

- A body needs a line `Issues:` with keys, or `Issues: none` with a reason.
- A title with a key is refused. A branch name is no longer checked.
- Keep what only this repository has: the `develop` integration branch and `maxBuffer`.

Say the same in `AGENTS.md`, in the procedure of the git workflow skill and in the pull request template. `AGENTS.md` now forbids keys in titles, bodies and branch names; keep them out of titles and branch names only.

### Documentation unit tests

Three tests of `docs.units.integration.test.ts` fail, also without this work: "keeps readers and search on published content until approval, replacing pending revisions", "reports an unowned config and publishes another unit in the same batch" and "rolls the entire batch back when one unit fails content validation". Their sample pages no longer meet the page rules. For example, a `config` unit has the heading "Request", and its headings are now Keys, Precedence and Examples.

- Find the reason of each failure in the current code before changing anything.
- When the test data is out of date, correct the data and keep what the test proves. Do not weaken an assertion.
- When the code is wrong, stop on that test and say so in the report.

## Constraints

- Do not commit, push, or change a database other than the test one.
- No version fields, no compatibility code beyond the rule above.
- Add a test only where it would catch a realistic mistake. The table above needs one; so do the pull request rules.

## Out of scope

Everything else in the eleven phases.

## Verification

- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage`
- `node --test scripts/check-pr-policy.test.mjs`
- `pnpm --filter @876/projects-api typecheck`, and ESLint on the changed files
- The orchestrator runs the database tests. This machine has no test database, so do not start one.

## Deliverables

The changes, uncommitted, and the report `plans/ai-usage-accounting/reports/13-release-corrections.md` with the sections Summary, Cause, Fix, Changed files, Verification and Known limitations.
