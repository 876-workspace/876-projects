# Findings of phase 5

Line numbers are those of the phase branch. "Read" means found by reading, "run" means seen while running code. None of these is repaired here.

## Security

### Keys of several providers pass the local redaction

- Where: `cli/src/daemon/redact.ts:22`
- Wrong: `redactSecrets` knows `sk-`, GitHub, `pjdt_` and JWT shapes only. Printed in plain text ("Key … was rejected"), Google (`AIza…`), AWS (`AKIA…`), xAI (`xai-…`), npm (`npm_…`) and Slack (`xoxb-…`) keys and a password in a database URL stay as they are. `sdk/src/agent-activity.ts:43` has patterns for Google, AWS, Slack and URL passwords, and removes any run of 40 characters. The two lists differ.
- Who notices: anyone who can read a recovery report or a worker's file report. Their text passes `redactSecrets` only, and no redaction was seen in the report service of the API. The end reason of a worker is safe for these shapes, because the API passes it through the SDK list.
- Should happen: one list of patterns, used on both sides.
- Evidence: run for `redactSecrets` with made-up keys, all six came back unchanged. Read for the API.
- Sure: high for the redaction. That a report with such a key is stored as it is: Not confirmed. A database test that files one would settle it.

## Lost data or doubled work

### An unreadable list of reports counts as "no report"

- Where: `cli/src/daemon/api.ts:702`, used by `rex-forwarder.ts` (`readFailure`), `report-fallback.ts:30`, `engine.ts:4011` and `engine.ts:4098`
- Wrong: `reports()` returns null when the request fails, and `workerReport(null)` is null too. While the API cannot be reached, a worker that did file its report and then exits with an error reads as one that filed none. It is recorded as failed, or as never started within the first 15 seconds.
- Who notices: the orchestrator, which may give finished work out again.
- Should happen: "not readable" is kept apart from "none", as `sessionLookup` does. This phase only makes sure that such a worker gets no automatic fallback.
- Evidence: read. Sure: high for the code, no such case was seen live.

### A report file written right after the start can be ignored

- Where: `cli/src/daemon/worker-file-report.ts:49` (`expected.mtimeMs < input.startedAt`), test `cli/src/daemon/engine.test.ts:828`
- Wrong: the test "files the configured report as an ended-early handoff" fails in about two of three runs, also on the base without this phase. The worker's report file is on disk, yet the end says "without a report".
- Who notices: whoever runs the suite. In use, only a worker that writes its report within milliseconds.
- Should happen: a report written by this worker is taken, whatever the clock of the file system.
- Evidence: run, 2 failures in 3 runs on the branch, 1 in 1 on the base. The cause is Not confirmed: file times can lie a few milliseconds behind `Date.now()`. Logging both values in the failing test would settle it.

## Wrong or missing behaviour

### A fallback points to a recovery report that Rex workers do not get

- Where: `cli/src/daemon/launch/exit.ts:373` and `:444`
- Wrong: the note of a fallback says "read the recovery report for <execution>", but `handleRexExit` files one only for a lost worker, not for one that hit its quota or was signed out.
- Who notices: the replacement worker, which looks for a report that is not there.
- Should happen: file the report for these ends too, or leave the sentence out.
- Evidence: read. Sure: high.

### `endDetail` without an end reason is accepted and not stored

- Where: `apps/api/src/modules/delivery/delivery.runtime-service.ts:523`
- Wrong: for an ended process that sends no `endReason`, only `terminationReason` is stored. `endDetail` is dropped without a word.
- Who notices: a client that sends only `endDetail`. This phase sends the message in both fields, so nothing is lost here.
- Should happen: store it, or refuse it.
- Evidence: read. Sure: high.

### Reason texts of three notices are not sanitized

- Where: `apps/api/src/modules/delivery/delivery.notice-service.ts:282`, `:285` and `:288`
- Wrong: for a canceled, lost or quota end, `reasonText` goes into the notice as the client sent it. The start failure branch above sanitizes the same field.
- Who notices: the parent agent, which reads up to 900 characters of unfiltered text from another machine.
- Should happen: the same sanitizing in every branch.
- Evidence: read. Sure: medium. Not confirmed whether a later step sanitizes the notice; a test with a made-up key in `endDetail` would settle it.

### Rex reads as unhealthy every ten minutes

- Where: `cli/src/runtimes/rex-client.ts` (`events`, `STREAM_MS`) and the end of the loop in `rex-forwarder.ts` (`run`)
- Wrong: the event stream is stopped on purpose after ten minutes. The forwarder then sets Rex to unhealthy, waits five seconds and connects again.
- Who notices: whoever looks at the fleet in that moment. Events in the gap are caught by the reconcile that follows.
- Should happen: a planned renewal keeps the health as it is.
- Evidence: read. Sure: high for the flag, Not confirmed whether a published sample ever carries it.

### Errors while handling a Rex event are swallowed

- Where: `cli/src/runtimes/rex-forwarder.ts` (`run`, `this.queue(() => this.event(event)).catch`)
- Wrong: the comment expects a block that closed early, but every error lands there, also a full disk while the end of a worker is written. Nothing is logged.
- Who notices: nobody, which is the problem. The next reconcile, up to a minute later, tries again.
- Should happen: log what is not a missing block.
- Evidence: read. Sure: high.

### A refused handshake leaves its connection open

- Where: `cli/src/runtimes/rex-client.ts:194` (`WebSocketConnection.open`)
- Wrong: when Rex answers with another status or protocol, the call fails but the socket is not closed. The headers it waits for have no size limit either.
- Who notices: a daemon that runs for days next to a Rex that refuses it.
- Should happen: destroy the socket on every failed handshake.
- Evidence: read. Sure: high for the code, low that it matters in daily use.

### An IPv6 endpoint is refused only after the ticket is used

- Where: `cli/src/runtimes/rex-client.ts:759`
- Wrong: the check comes after both connections are open and the ticket is sent.
- Should happen: refuse before connecting, or support it.
- Evidence: read. Sure: high.

### The same check stands twice

- Where: `cli/src/runtimes/rex-forwarder.ts:509` and `:522`
- Wrong: the "Rex restored a fresh shell" branch is repeated a few lines below itself. The second copy cannot find anything the first left.
- Should happen: delete the second.
- Evidence: read. Sure: high.

### The database check fails on the base, so CI skips the rest

- Where: `ReminderOffset.retryAt` in `apps/api/prisma/schema`, reported by `scripts/check-database-schema.mjs`
- Wrong: the column is a `DateTime` without `@db.Timestamptz(3)`. `pnpm check:database` exits with 1, and the `verify` check of every pull request stops there. The typechecks, the Docs, SDK and MCP tests after it never run.
- Who notices: every pull request is red, and a real failure behind it stays hidden.
- Should happen: the column gets its type with a migration, or a recorded exception.
- Evidence: run, on the base and in CI. Sure: high.

## Tests

### Three tests depend on the Git settings of the machine

- Where: `cli/src/knowledge-sync.test.ts:92` and `:164`, `cli/src/run-finalize.test.ts:2603`
- Wrong: they fail where Git rewrites `git@github.com:` addresses to `https://`, as on a cloud computer. They read the global Git settings of whoever runs them.
- Should happen: these tests run Git without the settings of the machine, those from `GIT_CONFIG_COUNT` included.
- Evidence: run. All three fail on the base too, and pass (46 of 46) once those settings are gone. Sure: high.
