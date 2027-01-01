# Findings: tool calls with one meaning

Line numbers are those of `feature/dependable-agent-tools` at `310d68bf`.

## Urgent

### The API lets any person with write access to a Project update or end every session in it

- **Where:** `apps/api/src/modules/agent-sessions/agent-session.routes.ts:140-149`, with `agent-session.controller.ts` `update` and `end`.
- **What is wrong:** the two routes check write access to the Project and nothing about who owns the session. A member who knows the id of a teammate's session can change its title, note, to-do list and Issue, or end it. The tools check the owner only when the process has a session of its own: a process without one may name any session id (`mcp/src/agent-session-tools.ts:1506-1517`), and the comment at line 1470, "The API re-checks who may write", holds only for delegated tokens (`delivery.worker-authorization.ts:343-364`).
- **Who notices:** the owner of the session, whose work ends or changes without a trace of who did it.
- **What should happen:** a person's credential writes only to sessions that this person owns, or an explicit right allows more.
- **Read or run:** read. **How sure:** sure that no owner check exists in the route, the controller or the service. Not confirmed whether the owner wants this for teams: I found no Decision about it.

### Ending a session as completed marks its unfinished to-dos as done

- **Where:** `apps/api/src/modules/agent-sessions/agent-session.service.ts:2886-2899`.
- **What is wrong:** `end` with the outcome `completed` sets every to-do that is still pending or in progress to completed. What was left open is lost, and the record says it was done. This now also holds for a list sent with the `end` itself.
- **Who notices:** whoever reads the session to see what remains.
- **What should happen:** an open to-do stays open or becomes skipped.
- **Read or run:** run against PostgreSQL: a session with one pending to-do ended as completed, and the to-do read `done`. **How sure:** sure about the behaviour. Not confirmed whether it is intended: no Decision found.

## Others

### An unchanged revision can hide a change of the current activity

- **Where:** `agent-session.service.ts:2304-2330` (`retrieve`), seen by `__tests__/session-tree.integration.test.ts:258`.
- **What is wrong:** the answer leaves out `activity` once time has passed, but the revision stays the same. A caller that sends `If-None-Match` gets a 304 and keeps showing the old activity.
- **Who notices:** a reader of the live view.
- **What should happen:** the revision covers the activity that the answer shows.
- **Read or run:** run. The test "never keeps a revision when time alone changed the answer" failed twice, also on the unchanged base. The run was within an hour of midnight UTC and the data of the test follow the clock. **How sure:** sure that the test fails; the cause is not confirmed. Adding the shown activity to the digest and running the test again at another hour would settle it.

### The size test of the live list fails by seven characters

- **Where:** `__tests__/live-records.integration.test.ts:411`.
- **What is wrong:** the answer has 6,007 characters and the limit is 6,000, also on the unchanged base.
- **Who notices:** whoever runs the delivery database tests.
- **What should happen:** the answer fits, or the limit is a deliberate new one.
- **Read or run:** run, twice. **How sure:** sure that it fails; not confirmed which field grew.

### One ended chat can block another chat on the same process

- **Where:** `mcp/src/agent-session-tools.ts:96`, `126` and `1509`.
- **What is wrong:** `endedBoundSessionOrgs` is kept for the whole process and organization, while bindings are kept for each chat. On a process that several chats share, the end of one chat's session makes an update by another chat without a bound session fail with "is not an owned session on this connection".
- **Who notices:** agents on a shared process, such as the Codex app server.
- **What should happen:** the mark belongs to the chat that ended its session.
- **Read or run:** read. **How sure:** Not confirmed. A test with two thread ids on one server would settle it.

### A takeover leaves no reason that readers understand

- **Where:** `apps/api/src/modules/delivery/delivery.repository.ts:4851`, and `delivery.finalization-repository.ts:526`.
- **What is wrong:** both write free text as the reason of the end. `parseEndReason` (`sdk/src/agent-end-reason.ts`) knows only its own list and answers null, so the session shows no reason.
- **Who notices:** the agent whose session was taken over, and the live view.
- **What should happen:** a reason from the list, with the text as its detail.
- **Read or run:** read. **How sure:** sure for `parseEndReason`. Not confirmed that no screen shows the raw text elsewhere.

### The session calls exceed their own size limit, and the test expects that

- **Where:** `mcp/src/gateway/sizes.test.ts:297`.
- **What is wrong:** the test is marked `it.fails` with the comment "Repaired in phase 3 by the shorter session end". The largest answer has 2,814 characters of text and 7,698 of data, the limit is 1,000. The phase it names belongs to an earlier plan.
- **Who notices:** every agent pays for the longer answer.
- **What should happen:** the answer of `end` fits the limit and the test passes normally.
- **Read or run:** run. **How sure:** sure.

### The database schema check fails

- **Where:** `scripts/check-database-schema.mjs`, for `ReminderOffset.retryAt`.
- **What is wrong:** the field is a `DateTime` without `@db.Timestamptz(3)`. `pnpm typecheck` starts with this check, so it stops there.
- **Who notices:** whoever runs the root typecheck.
- **What should happen:** the column has the type the rule asks for, or the baseline names it.
- **Read or run:** run. **How sure:** sure.
