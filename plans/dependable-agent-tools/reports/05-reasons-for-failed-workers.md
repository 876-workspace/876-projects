# Reasons for failed workers

Issues: PROJ-1500, PROJ-1108. Brief: `briefs/05-reasons-for-failed-workers.md`

## Summary

A worker in Rex that fails to start, or fails later, now gives the last error message of its own tool as the reason. The Codex example of the Brief reads: "The 'gpt-6.2-sol' model is not supported when using Codex with a ChatGPT account."

This was tested against stand-ins for Rex only. Rex is not installed here, as the Brief demands.

## Cause

As the Brief says, confirmed in the code. `endpointFromServer` returned null for `unix://`, so `terminalOutput` always failed on a normal installation. `failedLaunch` dropped that error and used Rex's `exit status 1`. The tap of a running worker reads through the same method.

## Changes

- `cli/src/runtimes/rex-client.ts`: `terminalOutput` connects over TCP or a Unix socket, to the primary endpoint first. New `endedOutput` reads an ended block with `rex capture --unwrap --trim`, for at most 2 seconds, and keeps the last 16,000 characters without a cut first line. When one long line is all there is, it keeps the last 300 characters of it, from a whole word on.
- `cli/src/runtimes/rex-forwarder.ts`: `readFailure` replaces `failedLaunch` and also covers failures after the first 15 seconds. The block is read before it is closed.
- `cli/src/daemon/recovery-report.ts`: `finalHarnessFailure` unwraps a message that is itself JSON (`detail`, `error.message`, `message`).
- `rex-config.ts` needed no change.
- `.changeset/reasons-for-failed-workers.md`: outside the Scope, asked for by the release rules.

## What is recorded

| End | `endDetail` | `terminationReason` |
| --- | --- | --- |
| Failed within 15 seconds | The message | None, as before. The end reason stays `startup-failed` |
| Failed later, no report | The message | `Exited with code 1: <message>` |
| No message in the output | `Exited with code 1 without an error message.` | The same |
| Output not readable | `Exited with code 1. Its output could not be read: <error>` | The same |
| Failed after its own report | None | `Exited with code 1` |

## Own decisions

- **The message stands in both fields.** The API stores only `terminationReason` when an end has no reason category, and drops `endDetail`. The exit code comes first, so that no text of a worker can read as a category such as `auth:`.
- **Quota and sign-in.** `handleRexExit` now gets the real output. A used-up quota or a missing sign-in therefore suspends the route and starts the one fallback, as that function was written to do and as workers outside Rex already get. The end reason that is sent stays as it was.
- **No fallback when the reports cannot be read.** The daemon cannot tell then whether the worker finished. The message is still recorded, but no output is passed on.
- **Exit code 0.** The output is never read. Within 15 seconds and without a report, the end stays `startup-failed`, and the reason reads "Exited with code 0 without a report."
- **Admission summary.** It said "Rex server restarted" for every observed exit. It now says how the worker exited, without output text.
- **Closed connections.** Opening a stream now ends when Rex closes the connection during the handshake or the caller stops. Before, it could wait forever, and the end of a worker waits for its tap.
- **`learnNativeRef` still uses `terminalOutput`,** also for an ended block. It needs the first line of the output, and `endedOutput` keeps the last ones.

## Checks

All on Linux, Node 22.24.

| Check | Result |
| --- | --- |
| Tests of `cli/src/runtimes` | 80 of 80 pass |
| Tests of `recovery-report` and `end-reason` | Pass |
| Changed tests on the old code | 13 fail, among them the Unix socket and every failure case. The 3 tests added after the review fail on the code before it |
| Whole test suite of `cli`, 2,931 tests | 2,930 pass, 1 skipped |
| The first run, with the Git settings of this machine | 4 failed, and the same 4 fail on the base |
| Typecheck of `cli` | Passes |
| ESLint on the changed files | 0 errors. 10 warnings, all there before |

Of the 4 failures of the first run, three in `knowledge-sync.test.ts` and `run-finalize.test.ts` come from the Git settings of this machine. The last run was made without those settings. The fourth, in `engine.test.ts`, fails in some runs only and passed this time. All are in the findings.

The whole suite ran on the final code.

## Not run

- Anything against a real Rex: `rex capture`, the Unix socket, and how Rex answers the `Host: localhost` header.
- Database tests: the Brief names none, and no API code changed.

## Known limitations

- A tool that is not signed in and still exits with 0 is recorded as "Exited with code 0 without a report.", without its own words.
- The exact text that `rex capture` prints is taken from the Brief.
- A failed worker without an error message gets the last plain line it printed, which may be ordinary text.
- The API shortens a start failure to 140 characters and other reasons to 300.
- `redactSecrets` misses the keys of some providers. The API removes them from the end reason, but not from everything else. See the findings.
