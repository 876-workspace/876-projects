# Codex session usage

## Summary

Each Codex response is one record, with the model that produced it. Newer files are read from their response records and older ones from their events. Repeated events, copied history and forks add nothing, and the requests of a sub-agent belong to the session that started it.

## Changes

- `usage-codex.ts` reads Codex requests from response records or from older events, with the model of each turn, and leaves out copied history.
- `findSessionFiles` matches the session id at the end of the name, reads `archived_sessions`, and finds the sub-agents that a session started.
- `usage-capture.ts` reads Codex files as a stream, like those of Claude Code. The limits come from the last 8 MB of the newest main file.
- `readCodexRollout` keeps only the limits and the plan.
- The API stores `speed: 'fast'` for a record without a tier when the launch chose the fast one.
- A part that does not fit its count, such as more cached tokens than input, becomes unknown and the request stays. The API would otherwise refuse the whole batch.

## Changed files

- `cli/src/daemon/usage-codex.ts` and its test (new)
- `cli/src/daemon/session-artifacts.ts`, `usage-capture.ts`, `usage-session.ts`, `usage-claude.ts`, `usage-readers.ts`, `usage-rescan.ts`, `usage-collector.ts`, `account-profile.ts`, `engine.ts`, `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/daemon/usage-capture.test.ts`, `usage-claude.test.ts`, `usage-readers.test.ts`
- `cli/src/daemon/__fixtures__/usage-sessions/codex-*` and `expected.json`
- `apps/api/src/modules/delivery/delivery.usage-records.ts` and its integration test
- `.changeset/codex-session-usage.md`

## Verification

Database tests ran on a throwaway Postgres 16.

| Command | Result |
| --- | --- |
| `vitest run` in `cli` for the `usage-codex`, `usage-capture`, `usage-claude`, `usage-readers` and `session-artifacts` tests | 72 passed |
| `vitest run` in `cli` for the `account-profile`, `usage-collector` and tap tests and `src/runtimes` | 168 passed |
| `vitest run src/daemon/engine` in `cli` | 115 passed |
| `vitest run --config vitest.delivery-db.config.ts` in `apps/api` for `delivery.usage-records.integration.test.ts` and `delivery.usage-migration.integration.test.ts` | 13 passed |
| `tsc --noEmit` in `cli` and `apps/api` | No errors. The SDK did not change |
| ESLint on the changed files | No errors |

Every fixture gives the values of `expected.json`. The rescan of a Codex session with a sub-agent runs in a temporary home folder in `usage-capture.test.ts`.

Existing expectations that changed or were removed:

| Test | Change | Why |
| --- | --- | --- |
| `usage-readers.test.ts`, the tests of the requests that `readCodexRollout` returned | Removed | The function reads only limits now. `usage-codex.test.ts` covers requests with real sessions. The tests of limits are unchanged |

Not run: a rescan against a real server and real session files. This environment has neither.

## Deviations

- A compressed `.jsonl.zst` file counts as missing. `engines` allows Node 22.13, which cannot decompress it without a dependency.
- Copied events of a fork are also skipped when they carry the time of the fork. A line within one second of the previous copied one is copied, as codeburn documents it.
- A second `session_meta` of another session marks an older sub-agent file as a copy, also without `forked_from_id`. For a fork of a fork, events are named after the first session.
- In a fork, a record whose `thread_id` names another session is skipped, so that the order of uploads does not decide who owns it.
- The last event of a file is sent when the next one arrives, or with the last read. A record that repeats it can still follow.
- A sub-agent has its own execution when the daemon, or the list of the rescan, knows a session with its id. Otherwise its requests belong to the parent.
- The tool's total of a session is the sum of the parent and its sub-agents, because the API compares it with everything stored for the session.
- The speed of the launch is filled in by the API and not by the machine tool, so that a rescan has it too.

## Known limitations

- A running session that writes only events sends its newest request with the next one, or at its end.
- A fork whose parent was never uploaded keeps only its own requests.
