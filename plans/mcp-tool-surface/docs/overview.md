# How the six tools work

Six MCP tools reach every 876 operation that agents may call.

## What you call

The tool list is the same for every caller, for the whole connection. Names, titles, descriptions, and input schemas are the text in `plans/mcp-tool-surface/guidance/tools.json`.

| Tool | Title | What it does |
| --- | --- | --- |
| `projects_context` | Get context | Returns your assignment, the project, the run, guidance, and docs for the paths you pass. Passing a Brief joins it as an attempt. |
| `projects_read` | Read records | Reads any record. Pass refs, or a filter to list or search. |
| `projects_write` | Change records | Creates, updates, links, or deletes records. One call sends up to 25 items of one resource and action. |
| `projects_describe` | Look up operations | Lists resources, actions, and workflows you may use, or returns one action's input schema. |
| `projects_workflow` | Run workflow | Runs one named multi-step operation, such as `delegate.start` or `docs.check`. |
| `projects_session` | Track session | Starts, updates, or ends your work session. |

`resource` and `action` are plain strings. The tool schema does not list every operation. You learn the input of one operation from `projects_describe`, or from the first invalid-input error for that operation on this connection.

No tool declares an output schema. Each result is text plus `structuredContent`.

## Why the list is six tools

Measured on 2026-11-16 from `tools/list` on the installed server, profile `full` (plan §1.2):

| Profile | Tools | Name, description, and input schema | About tokens | Output schema |
| --- | --- | --- | --- | --- |
| `full` | 229 | about 276,000 characters | about 121,000 | about 746,000 characters |
| `orchestrator` | 156 | about 198,000 characters | about 86,000 | — |
| `reader` | 128 | about 91,000 characters | about 40,000 | — |
| `agent` | 59 | about 88,000 characters | about 38,000 | — |
| `minimal` | 24 | about 40,000 characters | about 17,000 | — |
| `worker` | 22 | about 27,000 characters | about 12,000 | — |

The live profile was `full`, so every session loaded all 229 tools. Harnesses without tool search pay that cost on every uncached turn.

The plan's target (plan §2, and the character total stated in `guidance/agent-text.md`):

- 6 tools.
- 6,011 characters of name, title, description, and compact input schema. The ceiling is 8,000. That is about 98% less than `full` and about 93% less than `agent`.
- One server-instruction text, about 1,300 characters, under a ceiling of 2,500. No profile variant.
- No output schema. The plan also requires a default `projects_context` result of at most 8,000 characters.

These after figures are the plan's targets. This page does not repeat a Claude Code, Codex, or agy measurement. TODO(verify): the harness before-and-after numbers from Phase 6.

## Who may call an operation

Visibility and authority are separate.

Every caller sees the same six tools. The server does not swap the tool list when a session starts, and the 60-second feature refresh updates features in memory. It does not send `notifications/tools/list_changed` from `createFeatureAwareMcpServer`.

Authority comes from the caller: a delegation token, the session role reported by `projects_session`, or the service key. Each operation runs through the wrapped handler chain: forgiving input, authorization, card delivery, live guidance, and notices. A gateway call cannot do what a direct call of that operation could not do.

`projects_describe` and dispatch both consult the same preview of that policy. An operation whose feature is off disappears from describe and is refused on dispatch. Describing an operation does not grant permission to run it.

Eighteen inventory rows are operator commands. Agents do not call them. The server names the `eight76` command to run. See [Move from a legacy tool to an operation](migration.md).

## What a result looks like

Every gateway result, success or error, starts with one line that names what ran, then a blank line, then the body. The line exists because a harness may show only the tool title, such as "Change records".

| Tool | First line |
| --- | --- |
| `projects_read` | `issue.get: PROJ-1` for one get, or `issue.list: 2 record(s)` for a list or a batch |
| `projects_write` | `issue.update: <id> updated` for one item, or `issue.update: 2 of 3 succeeded` for a batch. A dry run appends ` (dry run)`. |
| `projects_workflow` | `docs.check: done`, or `started`, `previewed`, or `failed` |
| `projects_context` | `context: assignment, project, run, guidance` |
| `projects_session` | `session.start: Gateway work` |
| `projects_describe` | `describe: all`, `describe: run_step`, or `describe: issue.get` |

The examples above are the shapes the tests assert, except the single-write id, which the write test checks with the pattern `issue.update: <token> updated`. The id is the record's key, identifier, or id when the result has one.

## See also

- [Make the first five calls](quickstart.md)
- [How operations work](operations.md)
- [Handle errors](errors.md)
- [Sources](sources.md)
