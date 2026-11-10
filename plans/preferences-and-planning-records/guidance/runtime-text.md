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
- `eight76 plans import` parser problem, one line per problem after the staged lines: `problem: {path}: {message}`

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

## 11. Attribution lines (Phase 09)

`code_attribution_get` by path, one line per change, newest first:

`{date} {harness}/{model} ({effort}) on Brief {briefKey} in Run "{runTitle}": {status} {path}{commitsSuffix}`

- `{date}` is `YYYY-MM-DD HH:MM` UTC of the change.
- Missing values print `unknown` (harness, model), and `(…)` is omitted when the effort is unknown.
- `on Brief {briefKey}` is omitted when there is no Brief.
- `{commitsSuffix}` is ` → commits {short shas joined with ", "}`, or empty.
- A commit with no attributed execution prints `{date} commit {shortSha} in Run "{runTitle}": {status} {path}`.
- With no changes: `No recorded agent changes for {path}.`

By execution: first line `{harness}/{model} ({effort}) changed {count} files{truncated}:`. `{truncated}` is ` (list truncated)` when the change was truncated, and empty otherwise. Then one `- {status} {path}` line per path, then `Commits: {short shas joined with ", "}` when there are commits.

`eight76 commits record` prints: `Recorded commit {shortSha} ({count} files) on Run {runId}.` On failure it prints `Could not record commit {shortSha}: {message}` and exits 1. Without stored credentials it prints `Could not record commit {shortSha}: not logged in to 876 Projects` and exits 1.

## 12. Brief context blocks (Phase 05, API `brief_context` Markdown)

Appended to the `brief_context` Markdown in this order, each only when it has content. These go after the existing content and before §2 (model guidance).

```
## Size

This Brief is {size}. {sizeSentence}
```

`{sizeSentence}` per size:
- small: `Follow it literally: every step names its file and function; do not make design choices.`
- medium: `Design is fixed by its Decisions; make only local choices and record them in your report.`
- large: `Work within its Decisions; record every architectural choice you make in your report.`

```
## Parent Brief

{parentKey} "{parentTitle}". This Brief implements these sections of it:

### {section heading}

{section text}
```

(One `###` block per cited section. When a section is not found in the parent: `### {heading}` followed by `Section not found in the parent Brief; ask the orchestrator.`)

```
## Shared rules

{body of the Run's shared-rules Brief}
```

```
## Binding Decisions

- {displayId} {title} (revision {pinnedRevision}): {decision text, first 1000 characters}
```

When a binding Decision was superseded after the snapshot, the line ends with ` Superseded by {newDisplayId}; ask the orchestrator before relying on it.`

```
## From earlier phases

- {briefKey}: {section heading}: {section text, first 1500 characters}
```

(One line per "Not done" or "Notes for the orchestrator" section found in the latest final report of each Brief this Brief depends on.)

```
## Settings for this Brief

{settings line from §1, built from the Brief's snapshot}
```

### Planning folder CLI extras (Phase 07c)

- Too many files: `Too many files in {dir} (more than 500).`
- Export refusing to overwrite: `exists: {path}` (one line per file, exit code 3).

## 13. Decisions in docs_check (Phase 10)

After the existing `docs_check` lines:

- One line per path with governing Decisions: `Decisions for {path}: {labels joined with ", "}`. Each label is `{planKey}/{displayId} {title} [{status}]`, or `{displayId} {title} [{status}]` without a plan key.
- One line per stale page: `Possibly stale because a Decision changed: {title} ({pageId}). Review it against {labels joined with ", "}.`

## 14. Delegation policy lines (Phase 06)

- Daemon, no allowed route (failure code `route-unavailable`): `No allowed model route for this Brief. Allowed: {list}.` `{list}` is the allowed selectors formatted with `formatModelSelector`, joined with ", ", or `all except denied` when the allow list is empty.
- Prompt trigger-word removal (one start-result warning per removed word): `Removed a feature keyword that is not allowed here: {word}.`

## 15. usage_summary text (Phase 08)

- First line: `Usage {since} to {until} by {groupBy} (estimated cost at public prices, not a bill):`
- One line per group: `- {key}: {input} in / {output} out tokens ({cached} cached), about {cost} {currency}`. `{cost}` has 2 decimals; when no price is known, the line ends with `cost unknown` instead of `about {cost} {currency}`.
- When limits exist: a line `Limits:`, then one line per reading: `- {harness} {windowKind}{ (model)}: {usedPercent}% used{, resets {YYYY-MM-DD HH:MM} UTC}`.
