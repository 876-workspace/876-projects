# AI usage ring and account detection

Project: PROJ
Issue: PROJ-1176
Goal: Accurate usage readings for every account

## Summary

The AI usage ring appears late or not at all, the usage sheet lists the wrong set of accounts, and the sheet does not look like the Claude mobile usage sheet it was modelled on. This plan fixes all three, from the daemon that detects accounts to the sheet that shows them.

What was found on `main` at 817c15379 and on the two fleet machines on 2026-12-21:

| Symptom | Cause |
| --- | --- |
| No ring while waiting or after a failure | `usage-control.tsx` returns `null` whenever there is no summary; the next try after a failure is 60 to 66 s later |
| A visible ring vanishes | `use-usage-summary.ts` drops the last reading on any 401 or 403 |
| Slow first answer | The summary route loads the whole fleet (machines, bindings, locks, executions), then resolves access twice |
| The "All usage" link never shows | The second access check names no permission, so `requireApiAccess` always answers 403 |
| 16 accounts listed instead of 10, plus OpenCode | A malformed saved `accountRef` on one machine, one record per OpenCode install, and records with no install left |
| Working accounts shown as signed out | An old sign-in refusal is never lifted by a newer successful reading |
| A plan upgrade is not noticed | A saved `planLabel` outranks the detected plan |
| Fixes to the readers do not reach the machines | The daemon rebuilds its tools and keeps running the old build |
| Two "Usage" titles, one capsule unused | The sheet body draws its own header under the one the overlay already draws |

The expected account list, which the finished work must show:

| Product | Accounts | Plan | Where |
| --- | --- | --- | --- |
| Claude | claude, claude2, claude3, claude4 | Claude Pro | Both machines, same four accounts |
| Gemini (Antigravity) | agy, agy2, agy3, agy4 | agy2 and agy3 Google AI Pro; agy and agy4 free | As installed |
| Codex | codex | ChatGPT Plus | As installed |
| DeepSeek through Vercel AI Gateway | deepseek | Credits | One machine |
| OpenCode | Shown once, no usage limits | None | Both machines |

## Decisions

- [Identity of a provider account](decisions/D01-provider-account-identity.md)
- [Source of the plan name](decisions/D02-plan-name-source.md)
- [Tools without usage limits](decisions/D03-tools-without-limits.md)
- [Evidence that an account is signed out](decisions/D04-signed-out-evidence.md)
- [Daemon restart after a tools build](decisions/D05-daemon-restart.md)
- [Read behind the usage summary](decisions/D06-usage-summary-read.md)
- [Ring visibility and the last reading](decisions/D07-ring-visibility-and-last-reading.md)
- [Usage sheet layout](decisions/D08-usage-sheet-layout.md)

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| 1 | Provider account identity and plan detection | PROJ-1046 | briefs/01-provider-account-identity.md |
| 2 | Sign-in refusals and failed reads | PROJ-1096 | briefs/02-sign-in-refusals-and-failed-reads.md |
| 3 | Daemon restart on a new build | PROJ-1178 | briefs/03-daemon-restart-on-a-new-build.md |
| 4 | Accounts read for the usage summary | PROJ-1177 | briefs/04-accounts-read-for-the-usage-summary.md |
| 5 | Usage ring states and last reading | PROJ-1176 | briefs/05-usage-ring-states-and-last-reading.md |
| 6 | Usage sheet and ring design | PROJ-1179 | briefs/06-usage-sheet-and-ring-design.md |
| 7 | Usage ring and account detection guide | PROJ-1180 | briefs/07-usage-ring-and-account-detection-guide.md |

Phases run in order; each builds on the branch of the one before. Phases 1 to 6 are code. Phase 7 is written after the code is merged and deployed.

## Risks

- **Account references change.** Preferring the identity read from the sign-in can give an account a new reference, which starts its history again. The runbook compares references on both machines before the daemons are updated.
- **A restart interrupts work.** The daemon restarts itself only when no launch or heavy job is active, and tries once per build.
- **An old number looks current.** Kept readings are muted, say when they were read, and lose their percentage once the limit has reset.
- **The polling controller is shared.** Faster retries are opt-in, so other live views keep their timing.
- **Not measured.** The web request itself was not timed. `eight76 fleet status`, which uses the same read, took 3.0 to 3.5 s, about 0.8 s of it CLI startup.

## Verification

- Each phase runs only the test files its Brief names, plus the typecheck of the packages it touches.
- The full typecheck runs once on the integration branch before the main pull request.
- After the deploy, the ring is visible on first load at 390 px and 1280 px, still visible with the summary request blocked, and the sheet lists the accounts in the table above.
