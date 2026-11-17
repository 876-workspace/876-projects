# MCP tool surface: from 229 tools to six

|                   |                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Status            | Approved (user, 2026-11-16: "yes all decisions accepted"). Orchestration: [runbook.md](runbook.md).                     |
| Repository / tree | `/root/projects/876-projects` (Projects Community), main worktree. No worktrees.                                        |
| Branch            | `feature/mcp-tool-surface`, cut from `main` once the current `feature/stripe-style-documentation` tree is clean.        |
| Compatibility     | None. Everything is v0 and in development: clean cut, no legacy mode, no aliases, no deprecation window, no "v2" names. |
| PRs               | One PR into `main` when every phase is complete (no phase PRs).                                                         |
| Out of scope      | REST API, SDK public surface, web app, other vendors' MCP servers (`claude-code-remote`, claude.ai connectors).         |

## 1. Problem, with measurements

### 1.1 What the screenshot shows

A fresh Claude Code cloud session (Sonnet, "update the production deploy") reported **74.1K context used**, of which **34K "MCP tools" loaded** and **121K "MCP tools (deferred)"**, 285 tools in total.

- The **34K loaded** is almost entirely Anthropic's `claude-code-remote` server (≈37 tools that load in full in every cloud session; `update_environment` alone is 4.2K, `update_trigger` 2.1K), plus 3 Claude Docs tools. 876 cannot change this, and local CLI sessions don't load it.
- The **121K deferred** is **876 Projects**. Claude Code's Tool Search holds it back and loads only the names (≈229 names, ~2–3K tokens). Each schema loads the first time its tool is searched for or called.
- So in Claude Code, 876 costs ~3K tokens up front plus the schemas of every tool the agent touches. Each tool it uses can cost 1–3K tokens.

### 1.2 Where 876 really burns usage

Codex, agy/Gemini, opencode and Command Code have no Tool Search and load **every** tool definition at startup. Every worker launched through `eight76 agent run` with the 876 MCP attached pays for the whole surface on every turn that isn't cached.

Measured 2026-11-16 by calling `tools/list` on the installed `/root/.local/bin/876-projects-mcp` (`/tmp/listtools.py`):

| Profile        | Tools   | name+description+inputSchema (chars) | ≈ tokens (Claude's 121K for `full` ⇒ ~2.3 chars/token) | outputSchema (chars) |
| -------------- | ------- | ------------------------------------ | ------------------------------------------------------ | -------------------- |
| **`full`**     | **229** | ~276K                                | **~121K**                                              | ~746K                |
| `orchestrator` | 156     | ~198K                                | ~86K                                                   | —                    |
| `reader`       | 128     | ~91K                                 | ~40K                                                   | —                    |
| `agent`        | 59      | ~88K                                 | ~38K                                                   | —                    |
| `minimal`      | 24      | ~40K                                 | ~17K                                                   | —                    |
| `worker`       | 22      | ~27K                                 | ~12K                                                   | —                    |

**The live profile is `full`.** `/root/.local/bin/876-projects-mcp` contains:

```bash
# Full tool set by default (user request 2026-11-07); an explicit profile still
# wins. Phase 07 of the agent-delegation plan removes this default.
export PROJECTS_MCP_PROFILE="${PROJECTS_MCP_PROFILE:-full}"
```

No launcher, harness config or Claude config sets `PROJECTS_MCP_PROFILE` (`grep` across `cli/`, `sdk/`, `~/.codex/config.toml`, `~/.gemini/*`, `agy*-home`). **Every session and every delegated worker in every harness gets all 229 tools.**

Other measured facts:

- Top-level descriptions are short: ~9.7K "char/4 tokens" across all 229 tools. The weight is in **input schemas** (e.g. `execution_create` 7.0K chars, `execution_update` 5.9K, `development_policy_update` 5.2K, `software_entity_upsert` 5.4K, `execution_review_submit` 5.0K, the `github_issue_*` writes 4–4.7K each). Parameter descriptions inside schemas total ~53K chars.
- Every tool declares an **`outputSchema`**, totalling ~746K chars (`brief_context` 44K, `run_context` 41K, `execution_context` 35K, `run_handoff` 28K). Claude Code doesn't give these to the model. Whether Codex/agy/opencode do is **unverified** (Phase 0).
- Every input schema repeats `"$schema": "https://json-schema.org/draft/2020-12/schema"` and uses `anyOf [T, null]` for optional fields.
- `tools/list` changes during a connection: `session_start(role="orchestrator")` calls `updateProfile` (`mcp/src/server.ts`), and a 60 s feature poll calls `sendToolListChanged()`. That breaks prompt caching in every harness, and the MCP 2026-07-28 spec says the tool list must not change as a side effect of other requests.
- `software_context` is required by the server instructions ("call software_context for your paths") but is **not** in the `agent` profile, so the documented defaults only work under `full`.

### 1.3 Review of the ChatGPT/Codex report

| Claim                                                                  | Verdict                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default agent profile is 59 tools; test budget 86,000 chars            | **Correct** for the source default (`agent-session-tools.test.ts:916-930`), and runtime matches (59). **But that profile isn't what runs.**                                                                                                                   |
| Worker profile 22 tools                                                | **Correct** (runtime 22).                                                                                                                                                                                                                                     |
| Full profile ~150 tools                                                | **Wrong.** Runtime `full` is **229**; 150 is a stale README number.                                                                                                                                                                                           |
| "Your session is probably on the full profile or a stale build"        | **Correct guess, now proven**: the wrapper defaults to `full` (your 2026-11-07 request, never reverted).                                                                                                                                                     |
| The 34K loaded is partly 876                                           | **Mostly wrong.** In Claude Code the 876 tools are deferred; the 34K is `claude-code-remote` and Claude Docs. The 876 cost is the 121K deferred catalog, paid in full by non-Claude harnesses.                                                                 |
| Sentry/PostHog/GitHub/Cloudflare MCPs contribute                       | **Not in this session.** Those are monorepo `.mcp.json` configs; none loaded here.                                                                                                                                                                            |
| Session role must not mutate `tools/list` (MCP 2026-07-28)             | **Correct**, and the feature poll does it too.                                                                                                                                                                                                                |
| Seven compact tools over an operation registry, read/write split, on-demand operation schemas, batching, named workflows | **Agreed**; this plan adopts it.                                                                                                                                       |
| "Maintain backwards compatibility / legacy mode / deprecation window / Interface v2" | **Rejected.** v0, no compatibility (user, 2026-11-16), and the repo's no-"V2" naming rule (agent-delegation plan, D17). One cut, legacy tools deleted.                                                             |
| Keep 6 authorization profiles plus a separate `PROJECTS_MCP_INTERFACE` | **Rejected.** One stable surface for everyone. Authority comes from the principal (delegation token or role) and is enforced per operation; profiles stop controlling visibility.                                                                               |
| Diagnostics UI (Phase 6) before shipping                               | **Deferred.** Not needed to stop the waste. A `doctor` line and a CI budget test cover measurement; a UI is a later, separate Issue.                                                                                                                          |
| Per-harness benchmarks across Claude, Codex, T3 Code                   | **Kept, trimmed** to Claude Code, Codex and agy (the harnesses actually used), one scripted scenario set.                                                                                                                                                       |

## 2. Goals and acceptance targets

1. **Exactly 6 MCP tools** for every caller, the same list for the whole connection.
2. **≤ 8,000 chars** of name + title + description + compact inputSchema across all tools. The verbatim definitions in `guidance/tools.json` total **6,011** (≈ 2.6K tokens): **≈ 98% less than `full`, 93% less than `agent`**. CI enforces it (D07).
3. **≤ 2,500 chars of server instructions** (the text in `guidance/agent-text.md` §2 is ~1,300), with no per-profile variants.
4. **No `outputSchema`** on any tool. Results are summary-first, and the default `projects_context` result is ≤ 8,000 chars.
5. **Every operation reachable today stays reachable**: through `projects_read`, `projects_write`, `projects_workflow`, `projects_context` or `projects_session`, or as an `eight76` command for operator actions. A coverage test maps all 229 legacy names; zero are unmapped.
6. **Authorization is unchanged in strength**: every operation runs through the same wrapped handler (`withToolAuthorization` and the rest) a direct call runs today. No principal can do anything it couldn't before.
7. **Measured**: Claude Code `/context`, and Codex and agy first-turn tokens, before (Phase 0) and after (Phase 6). The startup cost attributable to 876 falls by ≥ 90% in Codex and agy.

## 3. Design

### 3.1 The six tools

Their exact text is in [guidance/tools.json](guidance/tools.json) and is binding. They keep the `projects_` prefix so harnesses that don't namespace MCP tools (Gemini/agy) don't collide with built-ins.

| Tool                | Annotation          | Purpose                                                                                                                                                                                                              |
| ------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `projects_context`  | idempotent write    | Orientation in one call. Sections: assignment (joins a Brief), project, run, guidance (applicable guidance plus the role defaults), docs (for `paths`), handoff. Built from the 8 legacy context tools.              |
| `projects_read`     | read-only           | `{ resource, action: get\|list\|search\|history, refs ≤ 25, filter, fields, view, cursor, limit }`. Covers the 108 legacy read tools.                                                                                    |
| `projects_write`    | destructive         | `{ resource, action, items ≤ 25 [{ ref, input, expectedRevision }], idempotencyKey, dryRun, confirm }`. Per-item validation, authorization and result. Covers the 64 legacy single-record writes.                  |
| `projects_describe` | read-only           | No args: resources/actions/workflows the caller may use, plus operator-only commands. `resource`: its actions. `resource` + `action`: the input schema and an example.                                            |
| `projects_workflow` | destructive         | `{ name, input, dryRun, idempotencyKey, confirm }` for the 27 compound operations in §6.2.                                                                                                                             |
| `projects_session`  | write               | `action: start\|update\|end` with the existing session fields (`title`, `role`, `issue`, `stage`, `tasks`, `note`, `outcome`, `summary`, `changedPaths`, `acknowledgements`).                                              |

The outer schemas are small and static: `resource` and `action` are plain strings, never an enum of operations or a union of their schemas. The server validates `input` against the operation's canonical Zod schema. The first invalid-input error per operation per connection includes that schema, so a model that skipped `describe` recovers in one retry (D04).

### 3.2 Operation registry, by capture (no tool module is rewritten)

Every existing wrapper (`withForgivingInput`, `withToolAuthorization`, `withCardDelivery`, `withLiveGuidance`, `withNoticeAppender`, `withConformingOutput`) is a `Proxy` over `registerTool` (verified in `mcp/src/*.ts`). Phase 1 inserts a **capturing registrar** at the bottom of that chain, so each captured handler is the fully wrapped handler, with the same authorization, input forgiveness, card delivery, live guidance and notices as a direct call today. The ~229 `registerTool` calls across 27 modules (`tool-definitions.ts` 121, `planning-tools.ts` 27, …) aren't touched in Phase 1.

```
gateway tools (6) ──► registry.dispatch(id, args, extra)
                         │ catalog: route/effect/cli (from inventory.csv)
                         │ validate with the op's Zod inputSchema
                         │ feature check · cli refusal
                         ▼
             wrapped handler = notices(liveGuidance(cards(authorization(forgivingInput(handler)))))
                         ▼
             ProjectsOperatorClient → apps/api (unchanged)
```

- `mcp/src/operations/catalog.ts` is generated from [inventory.csv](inventory.csv) (route, effect, cli command per tool).
- Each operation has a `refParam` (the input field a `ref` fills), derived from its input schema.
- `registry.allowedFor(config, features)` filters `describe` by the same capability lookup authorization uses (`policyPreview`, extracted from `tool-authorization.ts`, so there's one implementation).
- Hosted packs register through the same chain and are captured with a derived id.
- In Phases 1–2 the registrar also forwards to the real server (the only temporary adapter); Phase 3a deletes that.
- Phase 3b renames registrations from legacy names to operation ids with a codemod driven by the inventory, so no source names a legacy tool afterwards.

### 3.3 Visibility vs authority

- One tool list for everyone. Deleted: `PROJECTS_MCP_PROFILE`, `forToolProfile`, the `agent`/`worker`/`orchestrator`/`minimal`/`reader`/`full` profiles, `updateProfile`, profile-specific instructions, and `sendToolListChanged` on role or feature change (D03).
- Authority per call from the principal: delegation-token grant, the session role from `projects_session start`, or the service key. It's enforced by the existing wrapped handlers and API permissions.
- Feature toggles hide operations from `describe` and refuse dispatch. The 60 s feature refresh stays; it no longer touches `tools/list`.
- Role defaults (`projects/{agent,worker,orchestrator}-defaults`) move out of the server instructions into `projects_context`'s guidance section.

### 3.4 Operator operations leave MCP (D06)

These 19 inventory rows have `route=cli`: `access_grant`, `agent_routing_get/config`, `development_policy_get/update`, `deployment_rollback`, `repositories_create/update`, `project_create`, `label_create`, the 6 `ai_catalog_*`, `usage_summary`, `fleet_status` and `runtime_capabilities_get`. Each becomes, or maps to an existing, `eight76` command (Phase 3c). The MCP refuses them with a message naming the command. Phase 0 moves any of them back to MCP if guidance requires an agent to call it.

### 3.5 Results

- `view: summary` by default: identifiers, title, status, counts and next cursor; one line per record.
- `detail` returns the operation's result unchanged; `fields` projects.
- Lists default to 10, max 50.
- Live-guidance and notice lines are preserved through projection.

### 3.6 Harness integration

- Claude Code: tool search still applies; six small tools may load up front.
- The permission `mcp__876-projects__*` keeps working.
- The PreToolUse matcher becomes `…|mcp__.*876.*__projects_session`.
- Hooks recognize `projects_session` and `projects_context` (Phase 4c).
- The wrapper's `full` default is deleted.

## 4. Decisions

| Id                                                  | Decision                                                  |
| --------------------------------------------------- | --------------------------------------------------------- |
| [D01](decisions/D01-six-gateway-tools.md)           | Six gateway tools over an operation registry              |
| [D02](decisions/D02-clean-cut-no-compatibility.md)  | Clean cut, no compatibility, no "v2" naming               |
| [D03](decisions/D03-one-stable-tool-list.md)        | One stable tool list; authority per operation             |
| [D04](decisions/D04-schemas-on-demand.md)           | Operation schemas on demand                               |
| [D05](decisions/D05-no-output-schemas.md)           | No output schemas; summary-first results                  |
| [D06](decisions/D06-operator-operations-in-cli.md)  | Operator operations move to the CLI                       |
| [D07](decisions/D07-budgets-are-tests.md)           | Budgets are tests                                         |
| [D08](decisions/D08-measure-in-real-harnesses.md)   | Measure in real harnesses                                 |

## 5. Phases

Who runs each phase, launch commands, order, review and record ids: [runbook.md](runbook.md). Every worker reads [briefs/00-shared-rules.md](briefs/00-shared-rules.md) first.

| Phase | Brief                                                                         | Size   | Worker        | Needs        | Outcome                                                                                     |
| ----- | ----------------------------------------------------------------------------- | ------ | ------------- | ------------ | ------------------------------------------------------------------------------------------- |
| 0     | [00-baseline](briefs/00-baseline.md)                                          | medium | 0a worker, 0b orchestrator | —   | Measurement script, reviewed inventory (229 rows), harness baselines                         |
| 1     | [01-operation-registry](briefs/01-operation-registry.md)                      | large  | worker        | 0            | Capturing registrar, registry, catalog, `policyPreview`; surface unchanged                  |
| 2a    | [02a-read-write-describe](briefs/02a-read-write-describe.md)                  | large  | worker        | 1            | `projects_read`, `projects_write`, `projects_describe`, projection, idempotency             |
| 2b    | [02b-context-session-workflow](briefs/02b-context-session-workflow.md)        | large  | worker        | 1            | `projects_context`, `projects_session`, `projects_workflow`, new instructions and role defaults |
| 3a    | [03a-cut-over](briefs/03a-cut-over.md)                                        | medium | worker        | 2a, 2b       | Six tools only; profiles, tee and list-changed deleted; budget test                         |
| 3b    | [03b-operation-ids-rename](briefs/03b-operation-ids-rename.md)                | large  | worker (swarm) | 3a          | Registrations keyed by operation id; MCP tests converted; suite green                       |
| 3c    | [03c-operator-cli](briefs/03c-operator-cli.md)                                | medium | worker        | 0            | `eight76` operator commands for every `route=cli` row                                       |
| 4a    | [04a-sdk-and-api-text](briefs/04a-sdk-and-api-text.md)                        | large  | worker (swarm) | 3b          | Guidance seeds, SDK and API text and name-keyed behaviour updated                           |
| 4b    | [04b-docs-skills-and-reference](briefs/04b-docs-skills-and-reference.md)      | medium | worker (swarm) | 3b          | Docs, skills, rules, templates; MCP reference shows 6 tools + operations                    |
| 4c    | [04c-cli-hooks-and-launcher](briefs/04c-cli-hooks-and-launcher.md)            | medium | worker        | 3b, 3c       | Hooks, launcher connect check, delegation and recovery text                                 |
| 5     | [05-security-and-protocol](briefs/05-security-and-protocol.md)                | medium | worker        | 3b           | Authorization-equivalence and protocol-stability suites                                     |
| 6     | [06-build-install-verify](briefs/06-build-install-verify.md)                  | medium | orchestrator  | 4a–4c, 5     | Install, host files, before/after numbers, three scenarios per harness                      |
| 7     | [07-handoff](briefs/07-handoff.md)                                            | small  | orchestrator  | 6            | Docs check, 876 records, one PR; deploy deferred to the final deploy                        |

The agent-facing text all phases install is in [guidance/agent-text.md](guidance/agent-text.md) and [guidance/tools.json](guidance/tools.json) (planning D17: the orchestrator writes it, workers copy it).

## 6. Resources and workflows

The authoritative mapping of all 229 legacy tools is [inventory.csv](inventory.csv) (`legacy_tool, operation, route, effect, legacy_profiles, definition_chars, notes`). Phase 0 reviews it. Draft counts: read 108, write 64, workflow 27, cli 19, context 8, session 3.

### 6.1 Resource summaries (verbatim, shown by `projects_describe`)

| Resource | Summary |
| --- | --- |
| `acceptance_criteria` | Acceptance criteria on an Issue |
| `access_request` | A worker's request for access to an Issue or capability |
| `activity` | Recent activity in a project |
| `authorization` | The user's recorded authorization for a piece of work |
| `brief` | A worker assignment on a Run step |
| `capture` | A captured idea or note waiting to be organized |
| `change_entry` | An entry in a change tour |
| `change_tour` | A guided tour of a change set |
| `code_attribution` | Which run or agent wrote which code |
| `code_branch` | The Git branch for an Issue |
| `code_pull_request` | A pull request linked to work |
| `correction` | A correction to a recorded fact |
| `custom_module` | A custom record module |
| `custom_record` | A record in a custom module |
| `cycle` | A scheduled iteration of work |
| `decision` | A recorded choice with its reasons |
| `decision_impact` | What a Decision affects |
| `decision_reference` | Links between a Decision and other records |
| `delegation` | A delegated worker's state |
| `deployment` | A recorded deployment |
| `development_reconciliation_candidate` | Code activity not yet linked to work |
| `discussion` | A discussion thread |
| `discussion_post` | A post in a discussion |
| `docs_gap` | Missing or stale documentation |
| `escaped_defect` | A defect found after release |
| `execution` | An agent session on a Run |
| `execution_item` | An item an execution worked on |
| `execution_report` | An execution's report of what it did and checked |
| `execution_rollup` | A summary across an execution and its children |
| `execution_timeline` | The timeline of an execution |
| `execution_turn` | One turn of an execution |
| `finding` | A review finding |
| `github_issue` | A GitHub issue linked to an 876 Issue |
| `github_repository` | A connected GitHub repository |
| `goal` | A result that groups Issues |
| `guidance` | A guidance document served by 876 |
| `initiative` | A group of projects toward one outcome |
| `initiative_update` | A status update on an initiative |
| `issue` | A unit of work with acceptance criteria |
| `issue_comment` | A comment on an Issue |
| `issue_dependency` | A blocking relation between Issues |
| `issue_development_link` | A branch, commit or PR linked to an Issue |
| `issue_plan` | An Issue's implementation plan |
| `issue_relation` | A non-blocking relation between Issues |
| `label` | A label for Issues |
| `phase_note` | A note on a plan phase |
| `plan` | A plan for a Goal or delivery |
| `plan_artifact` | A file or exhibit attached to a plan |
| `plan_document` | A document in a plan |
| `plan_exhibit` | An exhibit shown in a plan |
| `plan_feedback` | Feedback on a plan |
| `plan_phase` | A phase of a plan |
| `planning_capability` | What planning features are available |
| `preference` | A resolved preference setting |
| `project` | A project |
| `project_resource` | A link or resource on a project |
| `project_update` | A project status update |
| `record_attachment` | A file attached to a record |
| `release` | A release of a unit |
| `release_notes` | Notes for a release |
| `release_unit` | A releasable unit |
| `report` | A delivery, time, health or workload report |
| `repository` | A repository registered in 876 |
| `review_finding` | Findings from reviews |
| `review_pattern` | Recurring review patterns |
| `review_quality` | Review quality measures |
| `review_unreviewed` | Changes nobody has reviewed |
| `run` | A delivery run with steps and workers |
| `run_step` | A phase of a Run |
| `run_task` | A tracked task on a Run |
| `session` | An agent session |
| `software_entity` | A documented part of the software |
| `task_list` | A task list |
| `template` | A template for records |
| `time_entry` | Time recorded against work |
| `time_summary` | Totals of recorded time |
| `verification` | A recorded check and its result |
| `work_item_type` | A kind of work item |
| `workflow_state` | A workflow state for Issues |
| `workspace` | The current workspace |

### 6.2 Workflows

`capture.develop_into_plan`, `capture.promote`, `code.reconcile`, `delegate.cancel`, `delegate.start`, `delegate.wait`, `development.reconcile`, `docs.annotate_error`, `docs.check`, `docs.collect_reference`, `docs.draft`, `docs.init`, `docs.write`, `execution.report`, `execution.report_promote`, `execution.review`, `github_issue.publish`, `issue.mark_duplicate`, `plan.coordinator_claim`, `plan.import`, `plan.supersede`, `plan_artifact.publish`, `release.prepare`, `review.machine_scan`, `run.complete`, `run.workflow_apply`, `software.structural_seed`.

Each maps onto one existing compound operation; no new multi-step logic is written in this run.

## 7. Risks

| Risk | Mitigation |
| --- | --- |
| Models pick the wrong resource or action without per-tool names | `projects_describe`, the schema in the first error, examples; Phase 6 measures retries, with a follow-up Brief if > 1 per 5 writes |
| A generic write hides dangerous actions | `confirm` for irreversible actions, destructive annotations, operator ops off MCP, the same wrapped authorization per operation |
| A batch bypasses resource grants | Each item dispatched separately through the same wrapped handler; Phase 5 tests a mixed batch |
| Rebuilding `mcp/dist` mid-run switches every live session to half-built code | No builds between runbook §2.4 and Phase 6 (shared rules); measure from source |
| Install interrupts running workers | Install only when the fleet is idle (Phase 6 step 2) |
| Live guidance names old tools until the API deploy | The user chooses: publish now or wait for the final deploy (runbook §9, Phase 7) |
| Idempotency keys are per MCP process | Documented; keys guard retries within a session, which is the common case |
| Phase 3b is a wide change | The codemod rewrites only syntactic positions, driven by the inventory; the full suite must be green before commit |
| Size regresses later | D07 budget test |

## 8. Definition of done

- 6 tools, ≤ 8,000 definition chars, no `outputSchema`, instructions ≤ 2,500, stable `tools/list`: the budget test is green.
- Coverage test: 229/229 legacy tools mapped to an operation or `eight76` command.
- Phase 5 security and protocol suites green, with zero open Defects.
- Phase 6 measurements show ≥ 90% less 876 startup cost in Codex and agy, and the three scenarios complete in all three harnesses.
- No legacy tool name outside `inventory.csv`, fixtures, `catalog.ts` `legacy` fields and plan history.
- Guidance updated, and published or deferred by the user's choice.
- One PR from `feature/mcp-tool-surface`. Deploy deferred to the final deploy.

## 9. Adjustments after approval

| Date | By | Change |
| --- | --- | --- |
| 2026-11-16 | Original orchestrator (the planning session), at the user's request | **Display names and result lines.** Harnesses label tool calls differently: Codex shows the raw name, and Claude Code humanizes it ("Issue Create"). None of the 229 legacy tools set a `title`. With six gateway tools, every call would read "Projects Write" with the real operation hidden in the arguments. So: (1) each tool has a display `title` ("Get context", "Read records", "Change records", "Look up operations", "Run workflow", "Track session") at the top level and in `annotations.title` (`guidance/tools.json`, +63 chars, total 6,011); (2) property order puts the operation first (`resource`, `action`; `name`; `action`), so argument previews read "Change records · issue · create"; (3) every result starts with a line naming the operation (`guidance/agent-text.md` §5.1). Applies to Phases 2a and 2b (their briefs have a new section), D07's budget test, and Phase 5's protocol test (titles present). MCP has no way to give one call its own display name, so this is the closest equivalent. |

## 10. Folder

```
plans/mcp-tool-surface/
├── plan.md            ← this file
├── runbook.md         ← orchestration: who, order, launch, review, status table
├── inventory.csv      ← 229 legacy tools → operation, route, effect (Phase 0 reviews)
├── briefs/            ← 00-shared-rules, 00-baseline, 01, 02a, 02b, 03a, 03b, 03c, 04a, 04b, 04c, 05, 06, 07
├── decisions/         ← D01–D08
├── guidance/          ← agent-text.md, tools.json (verbatim agent-facing text)
└── reports/           ← one report per brief, written by its worker
```
