# Fleet changes at every check

## Objective

An orchestrator that watches its workers or works for hours without a message learns by itself when an account, a plan, a model or a machine changes.

## Scope

- `cli/src/integration/hook-run.ts`: `fleetDigestText` (line 559), `handleNotices` (near line 595), the `prompt` case (near line 1405)
- `cli/src/fleet-wait.ts`, and the output of `eight76 wait`, `delegate` and `run --brief`
- `mcp/src/delegate-tools.ts`: `delegate.start` and `delegate.wait`
- `cli/src/daemon/`: a small file that the daemon writes for the hooks
- `sdk/src/fleet-digest.ts`: `detectFleetEvents`

Read D07 first. Phase 3 defines the lines and what counts as a change.

**Start only when Phase 3 is merged into `feature/leaner-agent-calls`.** Another worker writes it. Both phases change `mcp/src/gateway/context.ts`, `session.ts`, `sdk/src/fleet-digest.ts` and the memory of what a session was told. Check that `context.ts` has the type `FleetAnswer` with `kind`. If it does not, Phase 3 is missing: do another phase first.

## Current code

| Moment | Fleet data |
| --- | --- |
| Session start | Full digest, from the server |
| A message from a person | Changes, at most every 3 minutes, from the server, with 800 ms to answer. None when there are notices |
| Tool use | Notices only, and only while the session delegates |
| `eight76 wait` for a worker | The end of the worker |
| `eight76 wait --fleet` | Events, when the orchestrator thinks of asking |

## Requirements

### 1. A local file for hooks

A hook at each tool use must not use the network. The daemon already reads the fleet. After each reading it writes `~/.876/daemon/fleet-digest.json` with the digest for this machine's user: `{ writtenAt, revision, entries }`, mode 0600, by writing a new file and renaming it. It writes only when the revision changed or the file is older than two minutes.

### 2. Tool use

In `handleNotices`, for a root session that is not a worker:

- Read the file. When it is missing or older than ten minutes, add nothing.
- Compare with `state.fleet`, what this session was told last. When something changed and the last fleet text is at least five minutes old, add the changes, at most 6 lines.
- These come at once, without the five minutes: an account that the session's own workers use is out or signed out; the plan or models of an account changed; a machine with the session's workers went offline.
- Save the new state in the same way as `prompt` does.
- The hook stays below 50 ms without changes. Measure it and write it in the report.

Which tools can add text at tool use is in `NOTICE_HARNESSES`. For the others nothing changes.

### 3. Message from a person

Notices and fleet changes can both be added, the notices first. Use the local file when it is fresh, and the server otherwise.

### 4. Waits and launches

The answers of `eight76 wait`, `delegate`, `run --brief`, `delegate.start` and `delegate.wait` end with:

```text
Fleet changes: agy2 now free, runs Gemini Helium, Gemini Hydrogen (was pro); claude2 low, 14% left until 15:00
Free now: hz-main 1 slot, powerhouse 3 slots; ready: claude2, claude4, agy, agy2, agy3, agy4
```

- The first line only with changes. The second after every end of a worker and every refused launch, because the next decision follows then.
- With `--json`, the same as `fleet: { changes, ready }`.
- A launch that failed because of the account or model adds the ready accounts that have a model of the same class, from the catalog. When there are none, it says so. It never starts another one by itself.
- `eight76 wait` also returns early when an account that the waited worker uses is out. Its exit code and first line say which: `Worker still open; its account claude3 is out until 12:40`.

### 5. One memory for all ways

Hook, command line and MCP server tell the same session. Keep what was told in the session's state file, with the lock that `updateState` uses, and let the MCP server of Phase 3 read and write it when it knows the session's native id. Otherwise the same change is told twice.

## Cases

| Situation | Told |
| --- | --- |
| No change for an hour, 200 tool uses | Nothing |
| `claude3` goes from 40% to 25% | Once, after at most five minutes |
| `claude3` goes from 25% to 22% | Nothing |
| The account of a running worker is out | At the next tool use |
| A plan changes while `wait` runs | With the answer of `wait`, and not again at the next tool use |
| The daemon does not run | Nothing at tool use; the server at the next message |
| Worker session | Nothing |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass. If an old test expects the old answer, change it and name it in the report.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.
- A hook never fails or delays a tool because of the fleet. Any error gives no text.
- No request to the server is added. Measure the requests of a session with 100 tool uses before and after.

## Out of scope

What counts as a change, and automatic choice of a worker.

## Verification

- Each row as a test, with a false clock and a temporary home folder.
- Two hooks at the same moment: one of them tells the change.
- The changed test files, and the typecheck of `cli`, `mcp` and `sdk`.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/04-fleet-changes-at-every-check.md`.
