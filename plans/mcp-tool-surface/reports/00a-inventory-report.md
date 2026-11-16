# Phase 0a report: measurement script and reviewed inventory

Brief: `impbrf_91ec2f5062054117a0cd4f443d1d2013` (PROJ-243 run 1). Branch `feature/mcp-tool-surface`. Nothing committed, nothing built.

## Outcome

Complete. `measure-mcp-surface.mjs` works against the built server and from source. `legacy-tools.json` holds the 229 names. Every `inventory.csv` row has a note. Four rows changed, and two of the changes contradict counts in `plan.md`.

## What changed (files)

- `scripts/agent-tools/measure-mcp-surface.mjs` (new, executable, prettier-formatted)
- `mcp/src/__fixtures__/legacy-tools.json` (new, 229 sorted names from the `full` run)
- `plans/mcp-tool-surface/inventory.csv` (notes on all 229 rows, four rows corrected)
- `plans/mcp-tool-surface/reports/00a-inventory-report.md` (this file)
- No `measure-mcp-surface.test.mjs`: `scripts/agent-tools` has no tests, so the brief says none.

## How the script works

`node scripts/agent-tools/measure-mcp-surface.mjs [--profile <p>] [--json] [--top 25] [--source]`

- Spawns `scripts/agent-tools/876-projects-mcp`, or `pnpm --dir mcp dev` with `--source`, in its own process group and kills the group on exit. Server stderr is ignored.
- Sends `initialize`, `notifications/initialized`, then paginated `tools/list`.
- Prints the tool count and the characters of `name`, `description`, compact `inputSchema`, `outputSchema` and `annotations`. It also prints the instruction characters, `name+desc+input` and the top N tools.
- `--json` prints one object with the same fields plus `top` and `tools: [{ name, descriptionChars, inputSchemaChars, outputSchemaChars }]`.
- Exits 1 on an unknown argument, a server exit, or no answer within 30 s.

## Measurements (observed, built server, 2026-11-16)

Characters are `JSON.stringify` lengths, compact. `name+desc+input` is the number the plan budgets (≤ 8,000 after the change).

| profile | tools | name | description | inputSchema | outputSchema | annotations | name+desc+input | instructions |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| full | 229 | 3904 | 38201 | 216826 | 682676 | 20315 | 258931 | 3053 |
| agent | 59 | 884 | 11098 | 71607 | 224925 | 5158 | 83589 | 3053 |
| worker | 22 | 321 | 4430 | 21546 | 88140 | 1836 | 26297 | 3598 |
| orchestrator | 156 | 2694 | 28127 | 158320 | 464133 | 13853 | 189141 | 6503 |
| minimal | 24 | 390 | 4548 | 32441 | 132506 | 2017 | 37379 | 3598 |
| reader | 128 | 2148 | 18938 | 67381 | 416131 | 11184 | 88467 | 963 |

- `outputSchema` is 682,676 chars on `full`, 2.6 times the budgeted part. D05 removes it.
- Largest tools on `full` (name+description+inputSchema): `execution_create` 6596, `execution_update` 5428, `software_entity_upsert` 4983, `development_policy_update` 4866, `execution_review_submit` 4688, `github_issue_publish` 4394, `github_issue_preview` 4108, `guidance_resolve` 4019.
- `--source --profile worker` gave the same numbers as the built server (22 tools, 26297).
- The draft CSV `definition_chars` column does not match these measurements (for example `execution_create` 7064 vs 6596). It is a different measure and I did not change it.

## Inventory review

Confirmed: 229 rows, no duplicates, names equal the `tools/list` names under `full`. `legacy_profiles` in the draft equals the measured `agent`/`worker`/`orchestrator`/`minimal` membership for every row (0 differences). The draft has no `reader` column, and `reader` presents 128 tools.

Notes: every row starts with `handler mcp/src/<file>.ts`, the file that calls `registerTool` for it. 223 rows matched a literal `registerTool('<name>'`. The other six were resolved by hand: `session_start|update|end` and `sessions_list` register in a loop in `agent-session-tools.ts`, `plan_import` in `plan-import-tools.ts` and `usage_summary` in `usage-tools.ts`, both via a name constant. Cross-check: route read or write agrees with `MCP_TOOL_POLICY` access for all 172 tools that have a policy entry.

### Corrections

| legacy_tool | was | now | why |
|---|---|---|---|
| `execution_report` | `execution_report.delete` | `execution_report.create` | The handler (`handleExecutionReport`) submits a report. It is the legacy projection writer; `execution_report_submit` is the first-class path. Effect stays destructive (annotation). |
| `work_context_get` | `context.project` | `context.handoff` | The handler returns coordinator takeover context for a Plan or phase (`plan` xor `phase`), not a project overview. |
| `release_impact` | `release.get_impact`, route read | `release.assess_impact`, route write, effect write | Annotated read-only, but `createGoal: true` creates an impact Goal (`handleReleaseImpact`; `tool-authorization.ts` requires `goal.manage` write and `releases.manage`). Through `projects_read` a harness could auto-approve a write. |
| `access_grant` | `eight76 access grant`, route cli | `access_request.grant`, route write | D06: `sdk/src/guidance/seed.ts` (notices table: "Grant with `access_grant`") and the notice text in `apps/api/.../delivery.notice-service.ts` tell the orchestrator to call it. |

Resulting route counts: read 107, write 66, workflow 27, cli 18, context 8, session 3 (draft: 108, 64, 27, 19, 8, 3).

### Other checks

- Non-`context` rows share no `operation`. The eight `context` rows reuse `context.assignment` (2) and `context.handoff` (2) by design.
- The other 18 `route=cli` rows stay cli. No seeded guidance or agent instruction (`sdk/src/guidance/seed.ts`, `sdk/src/guidance/agent-instructions.ts`) names them. Two API-generated messages do name a cli tool, and both need a text change in Phase 3c or 7: `apps/api/.../guidance.service.ts` ("Check the model id with `ai_catalog_models_list`") and `delivery.execution-policy-service.ts` ("Rewrite them with `development_policy_update`"). I noted both on the rows. Their text is outside Owns, so I did not touch it.
- `fleet_status` and `runtime_capabilities_get` are in the `agent` profile today but no guidance tells an agent to call them.
- Three rows have a route that differs from their annotation on purpose. `delegation_wait` and `phase_docs_draft` are read-annotated workflows, listed in `plan.md` §6.2. `brief_context` is a context row with write effect because it records an attempt.

## Call frequency

Not recorded per tool in a form I could query here. The data exists: the runtime ingest (`runtime.ingest.service.ts`, `maintainItem`) writes one `projects_execution_items` row per `tool.started` (columns `kind`, `title`, `started_at` in ms, `execution_id`). `title` is the harness `toolName`. `refineToolKind` sets `kind = 'mcp_call'` for names starting `mcp__` (Claude Code; the harness decides the Codex and agy naming). `projects_runtime_events.safe_attributes_json->>'toolName'` holds the same name. A 30-day count would be:

```sql
SELECT regexp_replace(title, '^mcp__[^_]+(-[^_]+)*__', '') AS tool, count(*)
FROM projects_execution_items
WHERE kind = 'mcp_call' AND started_at >= (extract(epoch FROM now() - interval '30 days') * 1000)::bigint
GROUP BY 1 ORDER BY 2 DESC;
```

I did not run it and added no `calls_30d` column. The only database configured in `apps/api/.env` is the hosted Supabase pooler, not a local fixture or test DB, and no local Postgres answers (`pg_isready`: no response). Adoption is also limited: only sessions observed by a runtime observer write items, and the name format varies by harness.

## Checks (command → result → observed)

| command | result | status |
|---|---|---|
| `node scripts/agent-tools/measure-mcp-surface.mjs --profile full --json \| node -e "…tools.length…"` | `229` | observed |
| `python3 -c "import csv;r=list(csv.DictReader(open('plans/mcp-tool-surface/inventory.csv')));print(len(r), sum(1 for x in r if not x['notes']))"` | `229 0` | observed |
| `node -e "const a=require('./mcp/src/__fixtures__/legacy-tools.json');console.log(a.length)"` | `229` (also sorted) | observed |
| `node scripts/agent-tools/measure-mcp-surface.mjs --profile <p> --json` for full, agent, worker, orchestrator, minimal, reader | exit 0 each, table above | observed |
| `node scripts/agent-tools/measure-mcp-surface.mjs --source --profile worker --top 3` | exit 0, 22 tools, same numbers as built, no leftover `tsx` process | observed |
| `node scripts/agent-tools/measure-mcp-surface.mjs --bogus` | exit 1, `Unknown argument` | observed |
| Script ignores `PROJECTS_MCP_PROFILE` after Phase 3a | not testable yet | not-run |
| Exit non-zero after a 30 s server timeout | no unresponsive server available | not-run |
| `pnpm exec prettier --write scripts/agent-tools/measure-mcp-surface.mjs` (one file) | formatted; `--check` on the fixture JSON passed | observed |
| `pnpm --dir mcp typecheck`, `pnpm --dir mcp test` | no `.ts` changed | not-run |

No build, install, commit, branch switch or production call. `git branch --show-current` printed `feature/mcp-tool-surface` before I started.

## Decisions made

1. `access_grant` goes to `write` as `access_request.grant`. "Grant" is the verb, and it sits under the `access_request` resource in §6.1.
2. `release_impact` goes to `write` as `release.assess_impact`. Plain impact reads now need `projects_write`. If the orchestrator prefers a read for the common case, the clean fix is to split the tool in Phase 1 (read-only `release.get_impact` plus a write for goal creation).
3. `execution_report` is mapped as `execution_report.create` rather than dropped, so the 229/229 coverage stays true. D02 may remove it later.
4. `plan_links_update` (`plan.link`, replaces associations), `issue_plan_upsert` and `software_entity_upsert` (`*.update`, create-or-update) keep their operations. I checked the semantics and left them.
5. I did not add `reader` to `legacy_profiles`. The column keeps the draft's four profiles.

## Contradictions found

- `plan.md` §3.1 (108 read, 64 write), §3.4 ("These 19 inventory rows have `route=cli`") and §6 draft counts no longer match the reviewed CSV: read 107, write 66, cli 18. The orchestrator needs to update the plan text and the Phase 1 and 3c briefs that cite 108/64/19. §3.4's list names `access_grant`, which is no longer cli.
- `release_impact` needs a decision on splitting (see Decisions 2).

## TODO(guidance) list

None. I wrote no agent-facing text.

## Not done / left

- Phase 0b (orchestrator): harness baselines, 0a table review, the commit.
- `calls_30d` (needs a local or fixture DB with runtime items, or the query run by someone with sanctioned read access).
- API message text naming `ai_catalog_models_list` and `development_policy_update` (Phase 3c or 7).
- No Brief acceptance criteria, verification checks or Decisions were recorded on this Brief, so there is nothing to map beyond the checks above. The six product acceptance criteria belong to later phases.
