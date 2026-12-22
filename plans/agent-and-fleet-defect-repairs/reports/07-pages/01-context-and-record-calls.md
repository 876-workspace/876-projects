Target: new page. No existing page found for this subject.
Unit key: `concept:mcp/context-and-record-calls`. Kind: `concept`.
Summary: What projects_context returns, how large replies are kept readable, and how record reads and writes behave.

# The context call and record calls

## The context call

`projects_context` is the first call an agent makes. It loads the assignment, then the sections that apply: `assignment`, `project`, `run`, `guidance` and `docs`. The `handoff` section is returned only when `include` asks for it.

An orchestrator or a local agent that passes no `include` also gets Fleet and Quota sections. A worker never gets them. Passing the `fleet` revision from an earlier call adds the Fleet section with only the changes. Fleet data appears in those two sections and nowhere else in the reply.

A session with no Issue still gets a reply. It shows the session id, the Run, "No Issue yet" and how to pick an Issue with `projects_session start`.

In the summary view, the text and the structured reply are each kept within 8,000 characters. When the structured reply is too large, the data beside the sections is dropped, largest first, and the attempt id is kept. The detail view is not limited.

If a reply does not match the schema a tool declares, the error names the fields that failed. It never includes their values.

## Record reads

- A Goal can be read by key or by id. The reply lists member Issues 25 at a time with their key, title, status, priority and assignee. Pass the returned `cursor` to `projects_read` for the next page.
- The Decisions of a Run include the Run's own Decisions and those of its Plan, each once.
- `issue` with the `search` action runs the Issue list with the text in `q` or `query`. It asks for the text when neither is given.
- A `list`, `search` or `history` read that names `fields` also keeps the count, the paging fields and empty lists, so no matches does not read as an empty object.

## Record writes

An item `ref` on a create action names the parent record. If `input` already names the same record it is accepted, and a different one is refused. A create action that takes no parent ref refuses an item `ref`, including on a dry run.

## Sources

- `mcp/src/gateway/context.ts`
- `mcp/src/gateway/read.ts`
- `mcp/src/gateway/write.ts`
- `mcp/src/gateway/projection.ts`
- `mcp/src/goal-members.ts`
- `mcp/src/handlers.ts`
- `mcp/src/tool-output.ts`
- `apps/api/src/modules/delivery/delivery.repository.ts` (`listDecisionsForRun`)
