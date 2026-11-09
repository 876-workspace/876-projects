# Runtime text

Text that code prints for agents. Install exactly, interpolating only `{placeholders}`.

## 1. Settings line in `guidance_resolve` results (Phase 01, MCP)

When the resolve result has agent-visible preferences, the MCP text result starts with one line:

`Project settings: {items}`

`{items}` joins `{label}: {display}` with `·` for each agent-visible key in catalog order. `{label}` is the definition's `agentLabel` (catalog, brief 01b) and `{display}` comes from the definition's `display(value)` function. Example:

`Project settings: plans in repo: ask · goals: on · cycles: off · writing: model discretion · briefs: detailed · costly features: none · usage: normal`

When nothing is agent-visible, the line is omitted.

## 2. Model guidance in `brief_context` Markdown (Phase 02, API)

Appended to the end of the `brief_context` Markdown when `modelGuidance` is non-empty:

```
## Guidance for your model ({model})

{for each card: "- " + card.summary, then each rule as "  - " + rule}

Read the full text with guidance_get("{slug}") if you need it.
```

`{model}` is the resolved model key. The last line repeats once per card, with that card's slug.

Target results in `guidance_resolve` text output (one line per target, after the existing guidance lines):

- With guidance: `Target {harness}/{model}: {slugs joined with ", "}`
- Without guidance: `Target {harness}/{model}: no model guidance`
- Unresolved: `Target {harness}/{model}: model not in the catalog; no model guidance`

`{harness}` prints `any` when absent; `{model}` prints `any` when absent.

## 3. Completeness findings after `execution_report_submit` (Phase 03, MCP)

When the API returns findings, the MCP text result gets one extra paragraph after the existing text:

```
Report check (does not block): {findings joined with " "}
```

Each finding text is from `templates.md` §"Completeness finding texts". No paragraph when there are no findings.

## 4. Preference update notice (Phase 01, MCP)

Preference writes advance the same guidance version, so the existing notice `Guidance updated: {slugs}` is reused. Preference changes have no slug, so the MCP prints the extra line `Settings updated: call guidance_resolve to read them.` when the version advanced and no guidance slug changed.

## 5. Codex goal line (Phase 06, daemon and `delegate` fallback command)

When the target harness is `codex`, the Brief has an objective, and the effective `agents.features.codex:goals` is `allow`, the worker preamble (`buildWorkerPreamble`, `cli/src/daemon/delegations.ts`) gets this line **first**:

`Before anything else, call create_goal with this objective: {objective}`

`{objective}` is the Brief's `objective` with newlines replaced by spaces. When the setting is `ask`, the line is not added. Instead the `delegate` result gets the note `Codex goal not requested: the codex:goals setting is "ask"; confirm with the user and retry with continuationNote "create a Codex goal".` When it is `disable` or `inherit`, nothing is added.

Goal verification line in `delegation_status` text per Codex child: `goal: created`, `goal: missing` or `goal: unknown` (session record unreadable).

## 6. Policy notices (Phase 06, server-derived notices)

| Notice kind             | Text                                                                                               |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `policy.model-denied`   | `{child} runs on {model}, which this project does not allow. It was not stopped; review its work.` |
| `policy.feature-denied` | `{child} used {feature}, which is not allowed here. It was not stopped; review its usage.`         |
| `usage.budget-warning`  | `Estimated usage for {scope} reached {percent}% of the {period} budget ({amount} {currency}).`     |

## 9. Report contract lines in the formatted Brief (Phase 03, SDK `sdk/src/delivery-brief.ts`)

They replace the current line `` `- Required sections: …` `` in the `## Report Contract` block. The `- Expected report kind:` line and the research-only lines stay unchanged.

- `` `- Report sections (required): ${required headings joined with "; "}.` ``
- `` `- Add when relevant: ${conditional headings joined with "; "}.` `` (omitted when there are none)
- `` `- Use headings that fit the work; the information must be there.` ``

## 8. Unresolved target warning (Phase 02, API)

Warning code `MODEL_UNRESOLVED` in `guidance_resolve` results, one per unresolved target:

`Model {model} is not in the AI catalog, so no model guidance applies to it. Check the model id with ai_catalog_models_list.`

## 7. CLI lines (Phases 07, 11)

- `eight76 plans import` summary: `Imported {folder}: {created} created, {updated} updated, {unchanged} unchanged, {staged} staged, {conflicts} conflicts.` followed by one line per conflict `conflict: {path}: {reason}` and per staged report `staged: {path}: {reason}`.
- `eight76 guidance import-repo` summary: `Archived {count} instruction files from {repository}@{shortSha} ({skipped} skipped: {reasons}). They are stored, not delivered to agents.`

## 10. Decision text formats (Phase 04, MCP `mcp/src/format.ts`)

- One Decision: `{displayId} [{status}] {title} (ID: {id})`. `{displayId}` is `D08`; when the Decision's Plan differs from the context (lists across a project), it is `{planKey}/D08`. Project-scoped Decisions without a Plan show `D08` alone.
- Empty list: `0 Decisions found.`
- Reference line: `{relation} {targetType} {targetId}` followed by `#{targetBlockId}` when a block id is set, and ` (pinned r{pinnedRevision})` when pinned.
- Referenced-by line: `referenced by {displayId} ({relation})`.
- History line: `r{revision} {YYYY-MM-DD} {author}: {note}`. `{author}` is the user id, the execution id, or `unknown`; `{note}` is `(no note)` when empty. After the revisions: `supersedes: {displayIds joined with ", "}` and `superseded by: {displayId}`, each only when present.
- Impact: first line `Impact of {displayId}: {docs} doc pages, {briefs} open Briefs, {issues} Issues, {goals} Goals, {plans} Plans, {phases} phases, {softwareEntities} software entities, {codePaths} code paths, {pullRequests} pull requests, {conflicts} conflicting Decisions.` Then one line per item: `- {type} {title or path or id} ({relation})`. With nothing linked, the single line `Nothing links to {displayId} yet.`

### Create with links (Phase 04e)

When `decisions_create` succeeds but adding its references fails, the success text gets the line:

`Decision created, but its links failed: {message}`
