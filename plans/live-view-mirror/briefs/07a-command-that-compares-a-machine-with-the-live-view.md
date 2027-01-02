# Command that compares a machine with the live view

Issues: PROJ-1830. Report: `reports/07a-command-that-compares-a-machine-with-the-live-view.md`. Follow D07 and D08.

## Objective

A difference between a tool and 876 is found on the machine every ten minutes, and not by the owner.

## Scope

- `cli/src/check-live-view.ts` (new), `cli/src/cli.ts` (group `check`), `cli/src/help.ts`
- `cli/src/daemon/mirror`, for the regular run

## Target design

1. **`eight76 check live-view [--json] [--session <id>]`** reads each running session of this machine in two ways: the tool's record through its `ToolSource`, and the live record from the API as a viewer gets it. It does not use the memory of the service. It prints one line for each difference:

   ```text
   agex_…  Claude Code  to-dos   tool 24 (2 in progress)   876 3   since 23:38
   ```

   Compared: to-dos (key, title, status, order), activity younger than three minutes, model, folder, running or ended, sub-agents, and whether the Issue on the card is open. Code 0 without a difference, 1 with one, 2 when it could not compare. A difference is checked again after 15 seconds before it counts.
2. **Regular run.** The service does the same every ten minutes. A difference that stands in two runs goes to the log and to the inbox of the owner, as in Phase 6, with the kind `agent.out-of-date` and the lines above.
3. **Usage.** Compare requests and processor time of the Projects API for each open session and hour, a day before and a day after, from Cloudflare's `workersInvocationsAdaptive`. The hour that Phase 3 measures decides before the release. A rise on live afterwards is repaired at once, or the tools go back. The lead measures this; the worker builds nothing for it.

A session whose tool has no `ToolSource` yet is listed as "not compared" and does not change the code.

## Tests to write

The comparison itself, on two made-up states for each kind of difference, and its three exit codes.

## Constraints

- The command only reads. It changes nothing in 876 or in the files of a tool.
- The regular run adds at most one request for a machine in ten minutes.

## Acceptance criteria

- [ ] With a list changed by hand in a copy of a task folder, the command prints that difference and ends with 1.
- [ ] The regular run reports a difference only when it stands in two runs, and once.

## Verification

The tests of `cli`, one run on a test server with its output in the report, and the typecheck of `cli`.

## State at the start

- Phase 3 is in this branch: `mirror/sessions.ts` lists the sessions, `mirror/sources/claude.ts` reads them. Use both.
- Phase 6 is built beside this in `/root/wt/PROJ-1806-out-of-date-mark`, where you may read and change nothing. It makes the notice kind `agent.out-of-date`. Read how it writes an entry, and build the regular run so that it needs only that kind and one call. Put what has to be joined under "To join" in the report.
- The list in 876 can hold a title with a secret removed, or cut at 300 characters. Compare after `normalizeTodos` and the same removal, or equal lists read as different.

## Joining the inbox after Phase 6

The review accepted the command and the regular run. This is the part "To join" of the report.

1. Route `POST /delivery/machines/:machineId/live-view-differences` with the key of the machine, checked as in `machineSessionStates`. Body: `{ differences: { session, field, tool, live, since }[] }`, at most 50, each text at most 200 characters. It is the whole set that stands in two runs, so an empty one closes the entries that are open.
2. The server takes a session only when it or its root is bound to this machine. Others are left out and change nothing. It writes one entry for a session, of the kind `agent.out-of-date`, for the person of the session, with the differences as text after `sanitizeActivityText` and the removal of secrets. The key starts with `check:<machine>:<session>:`. An entry of this machine whose session is not in the set is done.
3. `sweepOutOfDateNotifications` leaves keys that start with `check:` alone, except for a session that ended: that entry is done.
4. The service sends only when the set changed since the last send that was answered, so a machine without differences sends nothing. A failed send is tried at the next run.
5. Tests with PostgreSQL: a session of another machine, two differences of one session in one entry, the same set twice, an empty set, an ended session, and the sweep beside it.
