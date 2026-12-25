# Codex session usage

Draft. The phase was paused before its code was checked, so another session has to finish it.

## Summary

The code and the tests of the Brief are written. None of the new or changed tests has been run, and the last edits have not been typechecked.

## Changes

- `usage-codex.ts` reads Codex requests from response records or from older events, with the model of each turn, and leaves out copied history.
- `findSessionFiles` matches the session id at the end of the name, reads `archived_sessions`, and finds the sub-agents that a session started.
- `usage-capture.ts` reads Codex files as a stream, like those of Claude Code. The limits come from the last 8 MB of the newest main file.
- `readCodexRollout` keeps only the limits and the plan.
- The API stores `speed: 'fast'` for a record without a tier when the launch chose the fast one.

## Left to do

1. Run and fix `usage-codex`, `usage-capture`, `usage-claude`, `usage-readers`, `session-artifacts`, `account-profile`, `rex-forwarder`, `usage-collector` and `engine` tests in `cli`, and `delivery.usage-records.integration.test.ts` in `apps/api`.
2. Typecheck `cli`, `sdk` and `apps/api`. Run ESLint and format the new files.
3. Add a test on Postgres for the speed that comes from the launch.
4. Review the full diff once, add a changeset, and finish this report.
5. Merge the feature branch, main and `chore/projects-release-merge` again, set row 4 of the runbook to "In review", and open the pull request.

## Deviations

- A compressed `.jsonl.zst` file counts as missing. `engines` allows Node 22.13, which cannot decompress it without a dependency.
- Copied events of a fork are also skipped when they carry the time of the fork. A line within one second of the previous copied one is copied, as codeburn documents it.
- A second `session_meta` of another session marks an older sub-agent file as a copy, also without `forked_from_id`. For a fork of a fork, events are named after the first session.
- In a fork, a record whose `thread_id` names another session is skipped, so that the order of uploads does not decide who owns it.
- The last event of a file is sent when the next one arrives, or with the last read. A record that repeats it can still follow.
- A sub-agent has its own execution when the daemon, or the list of the rescan, knows a session with its id. Otherwise its requests belong to the parent.
- The tool's total of a session is the sum of the parent and its sub-agents, because the API compares it with everything stored for the session.
- The speed of the launch is filled in by the API and not by the machine tool, so that a rescan has it too.
