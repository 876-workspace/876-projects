# Size of today's answers

## Objective

Know how much text each common call puts in an agent's context, so that the saving can be checked.

## Questions

1. How long are the answers of the calls that agents make most?
2. Which part of an answer does the agent see?
3. Which first attempts fail, and what do they cost?

## Findings

Measured with [the measuring script](measure-answers.py) on 2026-12-25, with the installed MCP server, built from `main` at `eea714391`, over its standard input. All calls only read; one was a dry run. Sizes are characters. One token is roughly four characters of such text; that is an estimate.

| Call | Text | Data | Seconds |
| --- | --- | --- | --- |
| `tools/list`, all seven tools | | 8,045 | |
| `projects_describe` | 9,776 | 14,860 | 0.4 |
| `projects_describe` `issue` | 1,094 | 1,709 | 0.0 |
| `projects_describe` `issue`, `create` | 3,250 | 3,490 | 0.0 |
| `projects_context` | 6,734 | 29,537 | 6.9 |
| `projects_context`, `include: ["assignment"]` | 2,716 | 9,653 | 1.2 |
| `projects_context`, `view: "detail"` | 11,221 | 51,852 | 4.1 |
| Issue, summary | 86 | 1,044 | 0.7 |
| Issue, detail | 656 | 4,304 | 0.6 |
| 10 Issues | 790 | 9,620 | 0.8 |
| 10 Issues, three fields | 1,140 | 1,162 | 0.8 |
| Goal with 21 Issues, summary | 1,459 | 20,183 | 1.7 |
| 10 Goals | 788 | 3,422 | 0.2 |
| 50 Plans | 4,305 | 8,237 | 0.6 |
| 10 sessions | 967 | 4,863 | 0.9 |
| 10 projects | 301 | 1,553 | 0.3 |

Failed first attempts:

| Call | Answer | Data |
| --- | --- | --- |
| `issue`, action `search` | A list of actions | 177 |
| `issue` list, filter `query` | All field names and the whole input schema | 2,688 |
| `goal` list, filter `project` with a key | Field names and the schema | 841 |
| `goal` list, filter `q` without a project | "Goal search needs a Project." | 90 |
| `fields` with an unknown name | A good answer without that field | 38 |

- For successful calls, Claude Code put the structured data into the conversation, and for failed ones the text. This was seen in one session and may differ in other tools.
- Adding `include: ["assignment"]` still returned 9,653 characters, because `fleetContext` is added whatever is included.
- Another orchestrator reported 117 attempts in the answer for one Run, and four or more calls to close work after a merge. These were not measured again.

On `feature/low-friction-agent-launches` the writes and the session start are already short. That build was not measured, because it is not installed. In its code, the context, the nested records and the errors are unchanged.

## Recommendations

Begin with the context: every session pays for it. Then nested records and errors.

## Limitations

One account, one organization and one measurement per call. The text of a real context depends on the assignment.
