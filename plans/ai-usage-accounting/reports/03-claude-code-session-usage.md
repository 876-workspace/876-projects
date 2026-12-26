# Claude Code session usage

## Summary

The machine tool finds every file of a Claude Code session, in all configured account folders and with its sub-agents, and reads each request once with its largest counts. It sends a request again when its counts changed, says when a session was read for the last time or left no file, and can read stored sessions again with `eight76 usage rescan`.

## Changes

- `findSessionFiles` replaces `findTranscript`. It searches the launch's own folder, the folders of configured accounts and the default ones, each once by real path. The transcript upload and the goal check take the newest main file.
- `usage-claude.ts` reads the requests. It splits cache writes by lifetime, keeps unknown counts unknown, and names the sub-agent.
- `usage-session.ts` reads files as a stream from the last position, and only parses lines with usage in them. A file that became shorter is read from its start.
- The capture sends new and changed requests in batches of 500. The last batch of an ended session carries `final` and the tool's own total. A session without a file is reported once and logged once.
- The parser of headless runs adds up `modelUsage`. The API compares that total with everything stored for the native session, also by earlier executions.
- `eight76 usage rescan` with `--since`, `--execution`, `--harness`, `--apply` and `--json`.
- The list of a machine's open sessions takes `ended=true`, `since`, `executionId`, `after` and `limit`, and then returns every session with a native reference.

## Changed files

- `cli/src/daemon/usage-claude.ts`, `usage-session.ts`, `usage-rescan.ts` (new), `usage-capture.ts`, `usage-command.ts`, `usage-readers.ts`, `session-artifacts.ts`, `engine.ts`, `launch-tap.ts`
- `cli/src/daemon/taps/claude-stream.ts`, `runner.ts`, `types.ts`, `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/daemon/usage-claude.test.ts`, `usage-capture.test.ts` (new), `usage-readers.test.ts`, `session-artifacts.test.ts`, `taps/runner.test.ts`
- `cli/src/daemon/__fixtures__/usage-sessions/`
- `sdk/src/machines.ts`, `sdk/src/resources/machines.ts`
- `apps/api/src/modules/delivery/delivery.usage.ts`, `delivery.machine-service.ts`, `delivery.machine-controller.ts`, `apps/api/src/modules/agent-sessions/agent-session.repository.ts`, `agent-session.machine-reads.ts` and their tests
- `.changeset/claude-session-usage.md`

## Verification

| Command | Result |
| --- | --- |
| `vitest run` in `cli` for `usage-claude`, `usage-capture`, `usage-readers` and `session-artifacts` tests | 61 passed |
| `vitest run src/daemon/taps src/runtimes` and the usage command tests in `cli` | 140 passed, 1 skipped |
| `vitest run` in `cli` for the engine and daemon integration tests | 94 passed |
| `vitest run --config vitest.delivery-db.config.ts src/modules/delivery/delivery.usage-records.integration.test.ts` in `apps/api` | 10 passed |
| `vitest run` in `apps/api` for `delivery.machine.test.ts` and `src/modules/agent-sessions` | 281 passed, 30 skipped |
| `tsc --noEmit` in `sdk`, `apps/api` and `cli` | No errors |
| ESLint on the changed files | No errors |

Both Claude fixtures give the values of `expected.json`: 54 requests in the main file, 49 in the six sub-agent files, and the same 54 for the two copies in either order.

Existing expectations that changed or were removed:

| Test | Change | Why |
| --- | --- | --- |
| `usage-readers.test.ts`, the Claude fixture, the Claude half of the malformed file and the line without an id | Removed, with the fixture `claude-session.jsonl` | `readClaudeSession` is gone. `usage-claude.test.ts` covers the same cases with real sessions |
| `session-artifacts.test.ts`, the direct call of `findTranscript` | Removed | The next assertion of the same test checks the same path in the metadata |
| `delivery.machine.test.ts` | The mocked rows have a project and usage | The list returns them |

Not run: a rescan against a real server and real session files. This environment has neither.

## Deviations

- The reader is `createClaudeUsageReader`. The name `readClaudeUsage` is taken by the reader of the `/usage` limits, and a session is read line by line instead of from whole texts.
- The rescan prints one line per session, not per execution. A shared session names its first execution and the number of others, because its files cannot be split in the dry run without the server's rule.
- A session of which one execution still runs is read without `done`, so nothing is removed. The daemon could have stored a request that the rescan did not see.
- A session is skipped when any of its projects has usage tracking off.
- The counts of one input come from one line, the one with the largest input, instead of the largest of each part. Parts of two lines could add up to more than their input, and the API refuses such a record.
- A result line whose totals are all zero is ignored. The documentation says that a crash can write one.
- A log line of a failed read has the kind of error without its message, because the message holds a path.

## Known limitations

- A changed record that waits in the outbox for more than 24 hours is dropped there, as before. A rescan recovers it.
- Sessions of a tool folder that is neither configured nor the launch's own are not read.
- A session that was forked holds copies of its parent's requests. They stay with the parent, so the rescan keeps showing a difference for the fork.
