# Tool calls with one meaning

Issue: PROJ-1546. Branch: `feature/dependable-agent-tools-03-tool-calls`.

## Summary

Five of the six calls run. The sixth, a start while a session is open, names both ways out with real ids. One of these ways differs from the Brief, because the call in the Brief is refused by the API.

## Different from the Brief

**The sixth call.** The Brief offers the same agent `update` with `session` and `issue`. The API refuses it for a session that has an Issue: "Only a session on the standing no-Issue bucket can move to another Issue" (run against PostgreSQL). A session without an Issue moves by the start itself and never gets this text. So the text offers `end` of the open session and then the same start again. It offers `update` only when the start names the Issue that is already open.

**A late to-do list.** A list in an `update` after the final report is not saved, and the answer says so. The API refuses every write to an ended session under the lock of the Run, and creating a to-do checks the Run again. An exception would be more than a small change in the service, so I left it out as the Brief allows.

## Causes and changes

1. **Every stage at the start.** `AGENT_SESSION_STAGES` of the SDK is the one list for the SDK type, the tools and the API. The casts are gone.
2. **The to-do list at the end.** `end` takes `tasks`, saves them, then ends. Before that it reads the session with the same `unfinishedChildren` function the API uses. When a child lacks an acknowledgement, nothing is saved and the API refuses the end. When the list cannot be saved, the session still ends and the answer says why the list is missing.
3. **Calls after the end.** The owner gets the recorded outcome and what was not saved. An `update` stays an error when neither a final report nor an `end` of this chat closed the session. It then holds the start call.
4. **The Issue of a comment.** `ref` of a create fills the field `ref`. Two different Issues are refused. The same Issue sent twice runs. A create without such a field refuses `ref` with the reason.
5. **The name of a workflow.** `workflow` counts as `name` when `name` is missing or the same. The published schema is unchanged.
6. **A start while a session is open.** Each of the seven situations has its own text, and the code stays `auth/forbidden-capability`.

Creates that take `ref`: `acceptance_criteria`, `issue_comment`, `issue_relation` and `run` require it. `issue_dependency`, `issue_development_link` and `run_task` take it as an option. All seven lost it before.

## My own decisions

- Ownership is checked before anything is told. The outcome goes only to a session that is bound, a child of it, or one this chat owned before. Every other caller gets the old error.
- A launched worker whose session 876 ended gets no start call, because it may not start one. The text tells it to inform its launcher.
- `end` without an id after the own `end` means the session that just ended, unless a child is still open on the connection. `update` without an id stays refused, so new work does not vanish.
- A start that names no Issue or project while a session is bound offers `update` of that session.
- The description of `ref` in `projects_write` now says what it does on a create. The copy in `mcp/src/__fixtures__/tool-surface.json` follows.
- `write.ts` and `corrections.ts` share one function for the input of an item, so a corrected call and a run call cannot differ.

## Repairs after the review

1. A start that names the open Issue by its id, or by its key in another case, is now seen as the same Issue. The text offers `update` and no longer tells the agent to end its session. The API reads a key in any case and an id as it is, and the comparison does the same.
2. When the to-do list was saved and the end is then refused for an unfinished child, the refusal says that the list was saved and the session is still open. After any other error it says that the list was saved and the end failed.
3. Found on the way, in the same path: when the session ends elsewhere between the save and the end, the answer said that nothing was saved. It now says that only the to-do list was saved.

## Checks

| Check | Result |
| --- | --- |
| All tests in `mcp/src/gateway` and `agent-session-tools.test.ts` | 307 passed, 3 expected failures that were there before, 0 failed |
| The other tests of `mcp` | 902 passed |
| `apps/api/src/modules/agent-sessions`, without database | 291 passed, 52 skipped |
| The same folder with PostgreSQL 16 | 50 passed, 2 failed. Both fail on the base too, see the findings |
| Changed tests on the old code | 16 fail, as they should. The 3 cases added after the review fail on the code before the repair |
| Typecheck of `sdk`, `mcp`, `cli` and `apps/api` | passed |
| Trial merge with Phase 2 as pushed on 1 January, 00:10 UTC | no conflict, typecheck passed, 88 tests passed |
| `pnpm check:database` | 1 violation in a file this phase does not touch |
| All tests of `sdk` | 2,154 passed |
| Docs tests of `apps/api` | 496 passed, 40 skipped |
| Root and `agent-runtime` typecheck | passed |
| GitHub `metadata` and `attribution` | passed. The first jobs did not start, for a billing reason that GitHub names |

No test of `sdk` changed: only a type did.

## Not run

- The steps of the GitHub job `verify` after its schema check, and `test:api:docs-db`. The job stops at `check:database`, which fails on the base too. I ran its `sdk`, `mcp`, docs and typecheck steps here instead.
- A real agent against a live API.
- The other database suites of the API.

## Known limitations

- The sub-agent call in the sixth text names the Issue of the child. Until Phase 2 is merged, the API puts such a child on the Issue of its parent.
- The API must be live before the tools: the present API refuses a start in the new stages.
- After a restart of the tools, a chat without a bound session gets the old error for an ended session, because its ownership cannot be shown.
