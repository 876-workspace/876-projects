# Tool calls with one meaning

Issue: PROJ-1546. Report: `reports/03-tool-calls-with-one-meaning.md`. Follow D02.

## Objective

The six calls below, which orchestrators and workers send every day, work or say plainly what to send.

## Scope

- `mcp/src/gateway/session.ts`, `write.ts`, `workflow.ts`, `corrections.ts`, `messages.ts`, `tool-definition.ts`
- In `mcp/src/agent-session-tools.ts`: `sessionSchemas`, the refusal texts in `session.start`, and `session.update` and `session.end`
- `apps/api/src/modules/agent-sessions/agent-session.schemas.ts` and the type of the stage in `sdk`

## Current code and target design

### 1. Every stage at the start

Sent: `{"action":"start","issue":"WID-2","role":"orchestrator","stage":"reviewing","title":"…"}`. Refused, because `sessionSchemas['session.start'].stage` and `agent-session.schemas.ts:80` accept `planning` and `implementing`, while the tool offers six.

`start` accepts the same stages as `update`: `planning`, `implementing`, `verifying`, `reviewing`, `blocked`, `waiting`. One list serves both, in the SDK, the tools and the API. Remove the casts `as 'planning' | 'implementing'`.

### 2. The to-do list at the end

Sent: `{"action":"end","session":"agex_…","outcome":"completed","summary":"…","changedPaths":[…],"tasks":[…]}`. Refused with "Not used by this action; remove: (tasks)".

`end` accepts `tasks`. The list is saved first, then the session ends. If saving fails, the session still ends and the answer names what was not saved. The rule that `end` names open children and asks for `acknowledgements` stays, and in that case nothing is saved and nothing ends.

### 3. Calls after the end

A final `execution.report` ends the session of a worker. Its next `update` or `end` fails with `agent-sessions/ended`.

- `end` for a session that has ended: no error. The answer gives the recorded outcome and says that the session had ended before. A different outcome in the call does not change the recorded one, and the answer says so.
- `update` for a session that ended with a final report: no error. The answer says that the session has ended and that nothing was saved. Exception: a list of tasks is still saved when the caller owns the session, because it is the last state of the work. Look at how the API refuses it and allow only the tasks there. If that means more than a small change in the service, leave it out, answer "not saved", and say so in the report.
- `update` for a session that 876 ended by itself, for example after an hour without activity, stays an error, because the agent is still working. The text says: start a new session, with the call.
- The checks of ownership run first. An ended session of somebody else is refused as today and does not reveal its outcome.

### 4. The Issue of a comment

Sent: `{"resource":"issue_comment","action":"create","items":[{"ref":"CORE-387","input":{"body":"…"}}]}`. `inputFor` in `write.ts:125` drops the `ref` of every create, and the operation then misses its own `ref`.

For a create, `ref` fills a field of that name in the input, if the operation has one and the caller did not give it. If both are given and differ, refuse. If the operation has no such field, `ref` is refused with a text that says so; today it is dropped without a word. Check every create in the catalog with a required `ref`, and list them in the report.

### 5. The name of a workflow

Sent: `{"workflow":"execution.report","input":{…}}`. `projects_workflow` takes `workflow` for `name` when `name` is missing. If both are given and differ, refuse. The published schema keeps `name` alone.

### 6. A start while a session is open

Sent: a start with an Issue, from a chat whose session is open on another Issue. The text is "parent: use your bound session to create a child", though the caller sent no parent. It is used for seven different situations in `session.start`.

Each gets its own text. For this one: which session is open, on which Issue, and the two calls that work. For the same agent, `update` with `session` and `issue`. For a sub-agent on this connection, `start` with `parent`. Both calls are written out with the real ids. The code stays `auth/forbidden-capability`. Do not choose for the caller: the tools cannot tell a sub-agent from its parent.

A delegated worker, whose token is bound to one execution, gets a text without the first call, because it may not move.

## Tests to write

One test for each call above through the gateway, as in `mcp/src/gateway/session.test.ts` and `write.test.ts`, and:

| Case | Expected |
| --- | --- |
| `end` with tasks and an open child without acknowledgement | Refused; list and session unchanged |
| `end` twice | The second is no error; the outcome stays |
| `update` of an ended session of another caller | Refused as today |
| `update` after an automatic end | Error with the start call |
| Comment with `ref` and another `input.ref` | Refused |
| Four comments in one call by `ref` | Four created |
| `issue.create` with `ref` | Refused with the reason |

## Constraints

- No general renaming of fields in writes. Only the cases here.
- `mcp/src/gateway/sizes.test.ts` limits the size of the tool definitions and of refusals (600 characters). Keep within it.

## Acceptance criteria

- [ ] The five calls succeed, and the sixth names both ways out with real ids.
- [ ] No text says "parent" to a caller that sent none.

## Verification

All tests in `mcp/src/gateway`, `agent-session-tools.test.ts`, the changed tests of `apps/api` and `sdk`, and the typechecks of `sdk`, `mcp`, `cli` and `apps/api`.
