# Get context

Returns your assignment, the project, the run, the guidance that applies, and the docs for paths you pass.

Passing a Brief joins that Brief as an attempt. The join happens once per call. Launchers and hooks usually start your session. Call this tool first.

## Arguments

From `guidance/tools.json`. Unknown properties are rejected.

- `brief` (string, optional). Brief ID from your prompt or `PROJECTS_BRIEF_ID`. When you omit it, the server uses `PROJECTS_BRIEF_ID` if that variable is set.
- `paths` (array of string, optional, at most 50). Files or folders you will change. The docs section is returned only when this array is non-empty.
- `include` (array of string, optional). Sections to return. Each item is `assignment`, `project`, `run`, `guidance`, `docs`, or `handoff`. When you omit it, every section that applies is returned except `handoff`.
- `view` (string, optional). `summary` (default) or `detail`.

## Result

The first line lists the sections that came back, in this order: `assignment`, `project`, `run`, `guidance`, `docs`, `handoff`.

```text
context: assignment, project, run, guidance
```

Then a blank line, then one block per section:

```text
## Assignment
## Project
## Run
## Guidance
```

`context.test.ts` asserts that first line and those four headings for `{ "brief": "brf_1" }` on a worker principal. `structuredContent` has the same section names, each `{ "text", "data" }`.

`summary` cuts each section at a line boundary. The caps are 3,000 characters for assignment, 1,200 for project, 1,200 for run, 2,000 for guidance, 1,500 for docs, and 1,500 for handoff. A cut section ends with `… (view: "detail" or projects_read for more)`. `detail` keeps the section text and skips summary projection.

A section that throws, or whose operation returns an error, stays in the result as `Unavailable: <message>`. The rest of the call still succeeds. `context.test.ts` asserts `## Run` followed by `Unavailable: Run service is down`.

Guidance is the resolved guidance text plus the role default (`projects/agent-defaults`, `projects/worker-defaults`, or `projects/orchestrator-defaults`). When the live default cannot be read, the bundled text is used. `context.test.ts` asserts that an orchestrator detail view then contains `Organize before you delegate`.

The role is orchestrator when the principal role or the last `projects_session` `start` role is `orchestrator`. A principal that is not an orchestrator is a worker. Otherwise the role is agent.

Sections that do not apply are omitted. With no Brief and no execution id, there is no assignment. With no run id, there is no run and no handoff. With no paths, there is no docs section. Docs with paths and no known project returns `Unavailable:` plus `The project for this work is unknown. Pass project, or an issue that belongs to one.` No test asserts that sentence.

The plan requires a default result of at most 8,000 characters. The handler enforces the per-section caps above. Those caps can add up to more than 8,000 characters before headings. TODO(verify): an overall 8,000-character cut.

## Errors

A rejected credential is refused before any section runs. `security.test.ts` asserts that the text contains `You may not `, `The delegation credential is no longer valid.`, and `To ask for access, create an access_request.` The action in that sentence is `get` and the resource is `context`.

The first line is `context:` with an empty section list when the refusal happens before sections are built.

## Example

Worker call from `context.test.ts` and `flow.test.ts`:

```json
{ "brief": "brf_1" }
```

The assignment operation is called as `{ "brief": "brf_1" }`. The project operation is called with the project id taken from the assignment. The run operation is called with the run id. The role default is loaded with slug `projects/worker-defaults`.

An orchestrator call with no Brief and `PROJECTS_PROJECT_ID=PROJ` returns the first line `context: project, guidance` (`context.test.ts`).

## See also

- [Make the first five calls](../quickstart.md)
- [Look up operations](projects-describe.md)
- [Handle errors](../errors.md)
