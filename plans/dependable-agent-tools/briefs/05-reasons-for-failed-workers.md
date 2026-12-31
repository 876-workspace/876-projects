# Reasons for failed workers

Issue: PROJ-1500. Also answers PROJ-1108. Report: `reports/05-reasons-for-failed-workers.md`

## Objective

A worker that fails to start, or fails later, says why in the words of its own tool.

## Scope

- `cli/src/runtimes/rex-client.ts`, `rex-forwarder.ts`, `rex-config.ts`
- `cli/src/daemon/recovery-report.ts`

## Current code

A worker started with a model that its account lacks prints:

```text
{"type":"error","message":"{\"detail\":\"The 'gpt-6.2-sol' model is not supported when using Codex with a ChatGPT account.\"}"}
{"type":"turn.failed","error":{"message":"…"}}
```

876 reports `startup-failed: exit status 1`. Run on 2026-12-31 against a real Rex 1.0.1, API revision 31:

- `RexClient.terminalOutput` throws "Rex data streams require a TCP server endpoint". `endpointFromServer` (`rex-client.ts:118-132`) returns null for `unix://`. The server of a normal installation listens on nothing else: `endpoint: unix:///run/user/<uid>/rex/server.sock`.
- `failedLaunch` (`rex-forwarder.ts:863`) catches that error without a word and returns `exit.error`, which is `exit status 1`.
- `rex capture -b <block> --unwrap --trim` returns the full output of a block that has ended, as long as the block is open. Blocks are started with `--keep-open`.
- The tap that reads a running worker (`rex-forwarder.ts:780`) uses the same method, so it reads nothing on such a server either.
- After 15 seconds (`LAUNCH_SETTLE_MS`) a failed worker is no failed start, and only `exit.error` is recorded. `onTerminal` also gets `outputTail: exit?.error ?? ''`.

## Target design

1. The client reaches the server at the endpoint it reports, TCP or Unix socket. `net.connect({ path })` serves the second. The WebSocket protocol on top is the same. If the endpoint list holds both, take the primary one. The `Host` header needs a value that a Unix connection accepts.
2. A new method of `RexClient` reads the output of an ended block with `rex capture --unwrap --trim`, bounded in time (2 seconds) and size (the last 16,000 characters). `failedLaunch` uses it, because the block has ended and the whole text is there. Keep one way for a running block and one for an ended one.
3. When the output cannot be read, the error is logged, and the reason says so: "Exited with code 1. Its output could not be read: <error>". Never the bare exit status.
4. `finalHarnessFailure` unwraps a message that is itself JSON: `{"detail":"…"}`, `{"error":{"message":"…"}}`, `{"message":"…"}`. The reason above reads: "The 'gpt-6.2-sol' model is not supported when using Codex with a ChatGPT account."
5. A worker that exits with another code than 0 later, without a final report, gets the last message of its tool as `endDetail` too, and `outputTail` holds the end of its output. The end reason stays what it is today: this phase adds words, not a new classification. A used-up quota and a missing sign-in keep their own reasons (`engine.ts:4200` shows them for the other path).
6. Secrets are removed by `redactSecrets`, as everywhere, before anything is stored. Output text goes nowhere but the reason and the present local use of `outputTail`.
7. The block is read before it is closed. Check the order in `terminal()` and in the cleanup of ended blocks.

## Tests to write

Use a small WebSocket server on a Unix socket in a temporary folder. The present tests of `rex-client.test.ts` have one for TCP.

| Case | Expected |
| --- | --- |
| `terminalOutput` on a Unix socket | The bytes and the exit code |
| The Codex output above, exit code 1 after 2 seconds | `startup-failed` with the sentence about the model |
| Plain text on stderr | Its last line |
| Output cannot be read | Exit code and the cause |
| Failure after 60 seconds without a report | The message in `endDetail`, reason as today |
| Output with an API key in it | Key removed |
| Exit code 0 | No failure text |

## Constraints

Rex is not on your machine and is not to be installed. Say so in the report. The orchestrator tests against the real one before the merge.

## Acceptance criteria

- [ ] No path records a bare `exit status <n>`.
- [ ] The tap of a running worker reads from a Unix socket.

## Verification

The tests of `cli/src/runtimes`, `recovery-report` and `end-reason`, and the typecheck of `cli`.
