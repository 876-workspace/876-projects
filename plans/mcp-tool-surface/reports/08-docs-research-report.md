# Docs research report

Stripe-style pages for the six gateway tools are in `plans/mcp-tool-surface/docs/`. This file is the worker report for brief `impbrf_1ea63f7052c249af9527464af6a013e7`.

## Outcome

The gateway documentation is written. It covers the six tools, the first five calls, one reference page per tool, operations, all 27 workflows, all 229 inventory rows, the agent-facing errors, and the sources. Examples come from the gateway tests or from source constants, and the pages say which. Five claims stay marked `TODO(verify)`. The missing summary for the word `workflow` stays marked `TODO(guidance)`, which is the sentence the code already prints. The pages follow `plans/stripe-style-documentation/research/C-standard-for-any-model.md`, and they keep those markers because this brief asks for them. This brief records no acceptance criteria and no verification checks of its own. Issue PROJ-243 criteria 1–7 were not re-measured here.

## Pages published

Each page is complete at the standard depth. Unconfirmed sentences are marked on the page and listed under Could not confirm.

| Path | Kind | Depth |
| --- | --- | --- |
| `plans/mcp-tool-surface/docs/README.md` | Index and reading order | standard, complete |
| `plans/mcp-tool-surface/docs/overview.md` | Concept: six tools, sizes, authority | standard, complete |
| `plans/mcp-tool-surface/docs/quickstart.md` | How to make the first five calls | standard, complete |
| `plans/mcp-tool-surface/docs/operations.md` | How resources, batches, and projection work | standard, complete |
| `plans/mcp-tool-surface/docs/reference/projects-context.md` | Reference | standard, complete |
| `plans/mcp-tool-surface/docs/reference/projects-read.md` | Reference | standard, complete |
| `plans/mcp-tool-surface/docs/reference/projects-write.md` | Reference | standard, complete |
| `plans/mcp-tool-surface/docs/reference/projects-describe.md` | Reference | standard, complete |
| `plans/mcp-tool-surface/docs/reference/projects-workflow.md` | Reference | standard, complete |
| `plans/mcp-tool-surface/docs/reference/projects-session.md` | Reference | standard, complete |
| `plans/mcp-tool-surface/docs/workflows.md` | Catalog of 27 workflows, plus three examples | standard, complete |
| `plans/mcp-tool-surface/docs/migration.md` | Map of 229 legacy tools, plus 18 operator commands | standard, complete |
| `plans/mcp-tool-surface/docs/errors.md` | Error and refusal catalog | standard, complete |
| `plans/mcp-tool-surface/docs/sources.md` | Repository files and web pages | standard, complete |

The predicted product module page for `plans/mcp-tool-surface` was not written. The brief forbids `docs/**`.

## Could not confirm

- Phase 6 harness before-and-after numbers in Claude Code, Codex, and agy. `overview.md` prints the plan's 2026-11-16 `tools/list` measurements and the plan's target sizes (6 tools, 6,011 characters, instructions about 1,300). A test of those targets was not run.
- An overall 8,000-character cut on the default `projects_context` result. The handler caps each section (assignment 3,000, project 1,200, run 1,200, guidance 2,000, docs 1,500, handoff 1,500). Those caps can sum past 8,000.
- The `nextCursor` value on a summary list. `projection.ts` sets it from the last item's string `id` when `hasMore` or `has_more` is true. No test asserts the value.
- The exact sentence when a gateway call has an unknown property. `security.test.ts` asserts `isError` and that the handler does not run. `agent-text.md` §5 does not give the sentence.
- These sentences are in the gateway source and no test asserts them: `This operation takes no refs; put identifiers in filter or input.`; `The project for this work is unknown. Pass project, or an issue that belongs to one.`; the success first line `delegate.start: started`; the describe heading `workflow — TODO(guidance): resource summary`.
- `projects_describe` for `agent_routing` names the catalog commands `eight76 routing show` and `eight76 routing set`. No test asserts that pair of words.

## Questions for a person

- What resource summary should `projects_describe` print for `resource: "workflow"`? `summaries.ts` has no `workflow` key, so the heading uses `TODO(guidance): resource summary`.
- Is the default context result supposed to be cut at 8,000 characters, or are the per-section caps the rule?
- Should `projects_session` rewrite an authorization failure into `You may not … To ask for access, create an access_request.`, as context and describe do? The session handler returns the operation error under the session first line.
- What sentence should an unknown gateway property use? The lenient adapter rejects it, and §5 has no text to copy.
- Who records the Phase 6 harness measurements? The overview leaves them as `TODO(verify)`.

## Not done

- No product page under `docs/`. Forbidden by this brief.
- `docs.check` was not run. A live call records requirement rows, which is a production write. A dry run of `docs.check` does not call the handler, because that operation's schema has no `dryRun` field, so it would not review these pages.
- No vitest, typecheck, formatter, or build. This brief does not ask for them, and the shared rules forbid `pnpm agent-tools:build`, `pnpm --dir mcp build`, and `pnpm --dir cli build`.
- No commit, push, or branch change.
- No second session. `projects_session` update and `projects_session` end both returned `agent-sessions/ended`. The attempt was already finished, so this continuation did not open another one.
- PROJ-243 acceptance criteria 1–7 were not re-checked. They are the issue's implementation criteria. This brief's contract lists none.

## What changed

New files, all under the brief's scope:

- `plans/mcp-tool-surface/docs/README.md`
- `plans/mcp-tool-surface/docs/overview.md`
- `plans/mcp-tool-surface/docs/quickstart.md`
- `plans/mcp-tool-surface/docs/operations.md`
- `plans/mcp-tool-surface/docs/workflows.md`
- `plans/mcp-tool-surface/docs/migration.md`
- `plans/mcp-tool-surface/docs/errors.md`
- `plans/mcp-tool-surface/docs/sources.md`
- `plans/mcp-tool-surface/docs/reference/projects-context.md`
- `plans/mcp-tool-surface/docs/reference/projects-read.md`
- `plans/mcp-tool-surface/docs/reference/projects-write.md`
- `plans/mcp-tool-surface/docs/reference/projects-describe.md`
- `plans/mcp-tool-surface/docs/reference/projects-workflow.md`
- `plans/mcp-tool-surface/docs/reference/projects-session.md`
- `plans/mcp-tool-surface/reports/08-docs-research-report.md`

No other path was edited.

## Decisions made

- Reference filenames are kebab-case: `projects-context.md` and the five siblings.
- Reading order is overview, quickstart, operations, the six reference pages, workflows, errors, migration, sources.
- The quickstart's five calls are context (`brief: brf_1`), describe `issue.update`, read `PROJ-1`, write `PROJ-1` to `in_review`, and session update. `docs.check`, `execution.report`, and session end sit under "What happens next", from `flow.test.ts`.
- Request and response examples use the ids the tests use (`brf_1`, `PROJ-1`, `prj_1`, `agex_1`, `ses_1`) and say they are test values. A single write's id is shown as `<id>` because the test asserts the pattern `issue.update: <token> updated`.
- External sources are Stripe (idempotency, errors, API reference), the Kubernetes API (verbs, discovery, dry run), and the MCP tools specification (2025-06-18). URLs are in `sources.md`.
- Where `agent-text.md` is narrower than the code, the pages follow the code. Wrong-tool text includes `context` and `session`. Operator refusals print the catalog `cli` string, which already starts with `eight76`.
- The draft route counts in plan §6 are explained from `inventory.csv` notes. `access_grant` moved from `cli` to `access_request.grant` (`write`). `release_impact` moved from an annotated read to `release.assess_impact` (`write`). Reviewed counts: read 107, write 66, workflow 27, cli 18, context 8, session 3.
- `execution.report` is submitted with the live schema names `bodyMarkdown`, `summary`, and `result`. Those are the contract's `reportMarkdown`, `reportSummary`, and `reportResult`.
- This continuation did not start a session. The attempt `agex_ed6906b7fff948f0ae131b8104f3966c` was already `failed` / `lost` when `projects_context` ran.

## Checks

- `git branch --show-current` → `feature/mcp-tool-surface` → observed.
- `projects_context` with brief `impbrf_1ea63f7052c249af9527464af6a013e7` → assignment and run returned; attempt 1 status `failed`, process `lost`, report status `partial`, predecessor report null → observed.
- `projects_describe` `workflow` / `execution.report` → required fields `execution` and `bodyMarkdown`; `status` `partial|final`; `result` `completed|partial|failed`; `kind` includes `documentation` → observed.
- Python count of `inventory.csv` → 229 rows; routes read 107, write 66, workflow 27, cli 18, context 8, session 3; effects read 127, write 73, destructive 29 → observed.
- Python compare of `migration.md` to `inventory.csv` → 229 data rows in file order, first `acceptance_criteria_create`, last `workspace_get`; 18 operator rows → observed.
- Python compare of `operations.md` resource table to `mcp/src/gateway/summaries.ts` → 80 keys, 0 mismatches → observed.
- Python compare of `workflows.md` names to inventory `route=workflow` → 27 names, missing none, extra none → observed.
- Opened `https://kubernetes.io/docs/concepts/overview/kubernetes-api/` in full on 2026-11-16. Discovery lists names, versions, and verbs and omits schemas. The OpenAPI v2 warning says published validation rules may not be complete, and usually are not. `kubectl apply --dry-run=server` runs validation and admission. → observed. `sources.md` was updated to that wording.
- Stripe idempotency, Stripe errors, and the MCP tools page were read in the research pass of this same brief and are cited in `sources.md`. They were not re-opened in this continuation.
- `projects_session` update → `agent-sessions/ended` / "This agent session has ended." → observed.
- `projects_workflow` `execution.report` → first line `execution.report: done`; report `agexrpt_5ac821ced8a14c9eb0fa8310f610c4fa`, sequence 2, kind documentation, status final, result completed. The tool also returned `Docs: nothing required.` → observed. The submitted body is this file as it stood before the submission bullets.
- `projects_session` end with outcome `completed` → `agent-sessions/ended` → observed.
- `pnpm --dir mcp exec vitest`, `pnpm --dir mcp typecheck`, `pnpm agent-tools:build`, `pnpm --dir mcp build`, `pnpm --dir cli build`, formatters, live `docs.check`, commit → not-run. The docs brief does not ask for tests. The builds and the commit are forbidden. Live `docs.check` would write requirement records.

## TODO(guidance)

- `workflow — TODO(guidance): resource summary`. `RESOURCE_SUMMARIES` in `mcp/src/gateway/summaries.ts` has no `workflow` key. `projects_describe` with `resource: "workflow"` prints that heading. Copied from the code. No replacement sentence was written.
- Operation summaries that become too short after tool names are stripped use `TODO(guidance): summary for {id}`. That rule is in `summaries.ts`. No current operation id was confirmed to be using the fallback.

## Contradictions

- Plan §3.1 and §6 still say read 108, write 64, cli 19, and §3.4 still lists `access_grant` among the cli rows. The reviewed `inventory.csv` is read 107, write 66, cli 18. The notes name the two moves (`access_grant`, `release_impact`). Plan text was left unchanged because this brief does not own it.
- Plan §2 asks for a default context result of at most 8,000 characters. The handler enforces per-section caps only.
- `agent-text.md` §5 lists the wrong-tool kinds as read, write, or workflow. The code also returns context and session. The pages follow the code.
- `agent-text.md` §5 shows the operator command as `eight76 {command}`. The catalog `cli` value already includes the `eight76` prefix, and the refusal prints that value. The pages follow the code.
- `projects_session` does not apply the "You may not" wrapper. Context and describe do. `security.test.ts` requires the wrapper for context and describe, and a weaker credential check for session.
- The brief's report contract asks for documentation sections. The run context also prints an implementation report contract. This file uses the brief's documentation sections, plus the shared-rules sections.
- The attempt was already marked failed and lost while these pages were on disk. No second session was started.

## What is left

The orchestrator can commit `plans/mcp-tool-surface/docs/` and this report. Phase 6 still owes the harness measurements. A person still owes a resource summary for `workflow`, and a decision on the 8,000-character context cap. The product module page, if it is wanted, belongs to a worker who may write `docs/`.

## Submission

`execution.report` for execution `agex_ed6906b7fff948f0ae131b8104f3966c`, kind `documentation`, status `final`, result `completed`. The workflow field `bodyMarkdown` is this file. `summary` is the short summary sent with the call.
