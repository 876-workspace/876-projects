# New session after an ended one

Issue: PROJ-1479. Report: `reports/10-new-session-after-an-ended-one.md`

## Objective

After its session ended, a conversation can start a new root session.

## Scope

- `mcp/src/agent-session-tools.ts`: only the start of a session, lines 860 to 1040
- the test file beside each of them

## Current code

- A start without `parent` is refused with "parent: use your bound session to create a child" when a session is bound.
- Near line 920: `if (!a.parent && envBound && !namesWork)` refuses at once, also when the session named by the environment has ended.
- Near line 1012: when `currentBound.data.state` is "ended" and `envBound` is set, it refuses too.
- `envBound` is the session a launcher gave to a worker. A worker must not turn itself into a root session.

## Requirements

1. When the bound session has ended and it was a root session (`parentId` is empty), a start without `parent` makes a new root session. It does not matter if the start names an Issue.
2. When the ended session has a parent, keep the refusal. Its text becomes: "Your session has ended. Report to the session that launched you."
3. When the bound session is still open, nothing changes.
4. When the session cannot be read, keep the refusal of today.
5. Write the order of the checks so that `retrieve` is called at most once for one session.

## Tests to write

- Ended root session of the environment, start without Issue: a new session.
- Ended worker session: refused with the new text.
- Open session: refused as today.

## Verification

`pnpm --filter @876/projects-mcp exec vitest run src/agent-session-tools --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
