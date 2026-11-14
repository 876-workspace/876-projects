# Agent-facing and reader-facing text

Text inside `text` fences is installed verbatim. Headings say where each text goes.

## 1. Preferences (`sdk/src/preferences/catalog.ts`, new group `docs`)

```text
key: docs.depth
group: docs
label: Documentation depth
description: How much documentation agents must write when they change code. Basic: what each feature does. Standard: how it works and every interface. Extensive: enough to understand the software without reading its code.
scopes: organization, team, project
values: basic, standard, extensive
default: standard
enforced: true
agentVisible: true
agentLabel: docs depth
```

```text
key: docs.gate
group: docs
label: Finish work without documentation
description: Whether a Run can complete successfully while required documentation is missing. Off: never blocked; what is missing is still shown. Contracts: blocked while a public interface is undocumented. All: blocked while any required page is missing.
scopes: organization, team, project
values: off, contracts, all
default: off
enforced: true
agentVisible: true
agentLabel: docs gate
```

Group label: `Documentation`.

## 2. Guide `projects/progressive-docs` (`sdk/src/guidance/seed.ts`)

changeSummary: `Add depth levels, what counts as a feature, the first map and documentation Runs`

### 2.1 Insert directly after the section `## The loop`

```text
## How much to write

The setting "docs depth" from guidance_resolve says how much is required. `docs_check` already applies it: it lists only the pages your organization's depth requires, and for each page the fields that depth requires.

- **basic**: feature pages and overviews, in plain words.
- **standard**: basic, plus rules, workflows your change touches and every interface.
- **extensive**: standard, plus screens, permissions, quickstarts, runbooks, examples and diagrams, with every field filled.

Writing more than the depth requires is always allowed. A page that leaves out a required field does not close its requirement; `docs_write` tells you which fields are missing.
```

### 2.2 Insert directly after the section `## How to break software down`

The text of `guidance/documentation-standard.md` §7 ("What counts as a feature").

### 2.3 Replace the section `## Writing a page` with

```text
## Writing a page

- Start every feature, workflow, business rule and overview with its purpose in plain words: two to five sentences that a person who does not read code can follow. No file names, function names or jargon. The technical detail comes after.
- Fill every field your depth requires. Structured fields are what the reader turns into tables, badges and diagrams, so they matter more than prose.
- Write what the code does today. Mark anything you could not confirm with `confidence: "inferred"` and say what is unknown. Never fill a field with a guess that reads like a fact.
- When the code makes a choice nobody decided, say so: mark the rule `undefined` and list the question. Those questions go to a person as proposed Decisions.
- Anchor every page to the source paths (and symbols) it describes.
- Keep sections short. Use tables for lists of fields, parameters or cases.
- Never include secrets, environment values, tokens or customer data.
```

### 2.4 Replace the section `## Starting a project` with

```text
## Starting on a repository: the first map

When `docs_check` reports no profile or an empty map, the orchestrator or solo agent makes the first map once. It is the same five steps for every repository:

1. **Detect.** The profile lists the applications, services and packages from manifests.
2. **Map.** Run `docs_init`. Pass the product modules the application declares in a catalog as `modules`. It creates the entities and stub pages.
3. **Generate.** Run `docs_collect_reference` for every generator the repository can feed: openapi, schema, typedoc, error-catalog, statistics. Reference pages fill in without anyone writing them.
4. **Outline.** Write the overview page of each application, service and package from its manifest, its README, its route list and its navigation. Read no other source. This is the only prose of the first map.
5. **Report.** Call `docs_gaps` for the Project and put its totals in your report: what is mapped, what is outlined, what is still a stub.

Do not document features, workflows or rules during the first map. They are written when their code changes, or in a documentation Run.

## Documentation Runs

A person can ask for an area to be documented without changing its code. That is a documentation Run: one Software Entity and what is under it, to the organization's depth.

1. Call `docs_gaps` with the entity. It lists the pages that are missing, stubs, stale or incomplete, each with its template and the source paths it is bound to.
2. Read only those paths. Publish the pages with `docs_write`, at most eight per call.
3. Call `docs_gaps` again. Finish when it lists nothing for that entity, or when what is left needs a person: list each such question.

A documentation Run changes no code. Split it by entity: one Brief per product area or subsystem.
```

## 3. Tool text

### `docs_gaps` (new read tool)

```text
List the documentation that is missing for one Software Entity and what is under it, or for a whole Project, at the organization's depth. For each page: its kind, its state (missing, stub, stale or incomplete), the fields still required, the compact template and the source paths it is bound to. Also returns totals by state. Read-only. Use it to plan a documentation Run and to report coverage.
```

```text
projectId: Project ID or key.
entity: Entity ID or key. Omit for the whole Project.
limit: Page size, up to 50.
startingAfter: Pagination cursor from a previous page.
```

### `docs_write` result lines

```text
Published {n} pages as drafts.
{unitKey}: missing fields required at depth {depth}: {fields}. The requirement stays open until they are filled.
```

### `docs_check` first line of its result

```text
Depth: {depth}. Gate: {gate}.
```

### `docs_collect_reference` generator descriptions

```text
typedoc: an SDK's public surface. Pass the JSON that TypeDoc prints for the package (typedoc --json). Creates sdk-resource and sdk-method pages with signatures, parameters and types filled.
schema: data models. Pass a Prisma schema file. Creates data-model pages with fields, relations and indexes filled.
```

## 4. Docs rules (`sdk/src/docs-rules.ts`)

Every rule gains `minDepth`. Existing contract-tier and behaviour-tier rules: `standard`. `feature-issue` and `container-overview`: `basic`. `component` and `module` (informational): `standard`.

New rules, all `minDepth: extensive`, tier `behaviour`:

```text
id: ui-surface
kind: ui-surface
label: Screen
requires: Publish or update a ui-surface page for each screen you added or changed: what it is for, where it is, who sees it, its parts, what each control does and what it shows when empty, loading or failed.
```

Paths: `/(?:^|\/)app\/(?:.*\/)?page\.[jt]sx?$/`, `/(?:^|\/)(?:screens|views|pages)\/.+\.(?:tsx|jsx|vue|svelte)$/`.

```text
id: permissions
kind: permissions
label: Permissions
requires: Publish or update the permissions page for what this code protects: the roles, each permission and what it allows, which records each role can reach, and every place a permission is checked.
```

Paths: `/(?:^|\/|[-_.])(?:permissions?|roles?|access|authoriz\w*|guards?)(?:[-_.][^/]*)?\.[cm]?[jt]sx?$/`. Placed before `business-rule`; remove `permissions?` from the `business-rule` pattern.

```text
id: runbook
kind: runbook
label: Runbook
requires: Publish or update the runbook of the service this deploys: how a change reaches production, how to roll back, how to tell it is healthy and what it depends on.
```

Paths: `/(?:^|\/)(?:netlify\.toml|vercel\.(?:json|ts)|render\.ya?ml|Dockerfile[^/]*|docker-compose[^/]*\.ya?ml)$/`, `/(?:^|\/)\.github\/workflows\/.+\.ya?ml$/`, `/(?:^|\/)deploy\//`.

State rule (no path), `minDepth: extensive`, tier `behaviour`:

```text
id: package-quickstart
kind: quickstart
label: Quickstart
requires: Publish a quickstart page for this package: what the reader will have working, what they need first, each step with code that runs as written, and what they see when it worked.
```

Created for a `library-sdk` container that has sdk-resource pages and no quickstart page.

`DOCS_MESSAGES` additions:

```text
incompleteFields: Page is missing fields required at depth {depth} ({n}). Fill them with docs_write.
gateAll: Required documentation is missing ({n}). Publish the pages with docs_write, or record a specific no-impact reason with docs_check.
```

## 5. Brief kind `documentation`

Template `brief-documentation` (`sdk/src/guidance/contracts.ts`), name `Documentation Brief`, summary:

```text
A documentation Brief asks one worker to document one Software Entity and what is under it, without changing code.
```

Sections (all `required` unless marked):

```text
goal: Goal | One sentence: the entity to document and the depth to reach.
entity: Entity | The Software Entity by key, and the keys of the entities under it that are in scope.
scope: Scope | The source paths the worker may read, and a statement that no code is changed.
pages: Pages to publish | The page list from docs_gaps: kind, unit key and state.
known: What is already known | Decisions that govern this entity and facts the worker must not rediscover. (conditional: when any exist)
verification: Verification | docs_gaps for the entity lists nothing, or only questions for a person.
report: Report | Where the report goes and its template.
```

Report template `report-documentation`, name `Documentation report`:

```text
outcome: Outcome | What is now documented, in three to eight plain sentences.
pages: Pages published | Each unit key, its kind and whether it is complete at the depth.
unconfirmed: Could not confirm | Each statement published as inferred, and what would confirm it.
questions: Questions for a person | Each choice the code makes that nobody decided, as a question with the options the code allows.
not-done: Not done | Pages still missing, with the reason.
```

## 6. Reader labels (`src/features/docs`)

```text
Reference
The rules it follows
What it is built on
No source is linked to these yet, so what they are missing cannot be worked out.
What depends on what
End-to-end workflows
System map
What changed
Undecided
Coverage
Glossary
In plain words
Checked against the code on {date}
Not yet checked against the code
The code changed after this page was checked
Written from indirect evidence
Nobody decided this
Propose a decision
Document this area
Not documented yet
{n} of {total} pages verified
```

## 7. Undecided: the proposed Decision

When a person chooses "Propose a decision" on an undecided rule or question, the Decision is created with:

```text
title: Decide: {question}
context: The code currently does this: {behaviour}. No person stated it. Source: {path}.
status: proposed
```

and a reference `governs` to the rule's Software Entity.

## 8. Guide `projects/process` (new entry in `sdk/src/guidance/seed.ts`, array `guides`)

- slug: `projects/process`
- name: `A common shape for a delivery`
- summary: `Where each record goes when a delivery makes one, for one agent or an orchestrator with workers, and how documentation fits in.`
- changeSummary: `Add a common shape for a delivery`

Body:

```text
# A common shape for a delivery

876 records the work; it does not prescribe how to do it. Follow the user's instructions and the repository's own process first. Use this shape when they give none, and use it to find where a record goes when you make one. Every record here is optional.

| Stage | One agent | Orchestrator with workers | Record, if you make one |
|---|---|---|---|
| 1. Start | Use the session you were given, or session_start once. | Same. | Session, Issue |
| 2. Understand | software_context for the paths or the concept you will touch. | Same, before you plan. | none |
| 3. Plan | For non-trivial work: a Plan, and a Decision for each choice. | A Plan, Decisions, and a Run whose Steps are the phases. | Plan, Decisions |
| 4. Assign | Skip. | One Brief per worker. | Briefs |
| 5. Build | Change the code. | Workers do this for their Brief. | Changes |
| 6. Report | A report when asked. | Each worker reports before it stops. | Reports |
| 7. Review | Run your checks. | Read the report and the diff, run the checks. | Review, Verification |
| 8. Close | Complete the Issue, then session_end. | Same. | none |

A typo or a one-line fix is stages 1, 5 and 8. A team that plans in its own tool, or not at all, skips stage 3 here. Nothing in this table blocks work.

## Documentation, when it is on: read, write, check

Documentation is the one part 876 computes for you. It works out what is owed from the code you change, whatever process you follow.

**Read.** Before you plan or change anything, read what is already known. software_context returns the entities that own your paths, their pages, the Decisions that govern them and the questions nobody decided. Read the pages before the code: they are shorter and they say why.

**Write.** After you change code: docs_check with the changed paths, docs_write for each page it lists, docs_check again. If you write a report, explain how the result works in plain words under "How it works now"; 876 adds the list of pages you published.

**Check.** Before you finish, docs_check until nothing is open. If you review someone else's work, read their pages with the diff: a page that restates the code, states a guess as a fact, or does not start in plain words needs fixing.

If you write a Plan, say in it which pages each phase will create or update and which undecided questions it settles. If you write Briefs, brief_context already lists the pages each worker owes.

## What 876 tells you

You do not need to remember this. 876 returns what is still open and the next call to make: in brief_context and guidance_resolve when you start, in docs_check and docs_write while you build, and in execution_report_submit and session_end when you finish. Follow the line that starts with "Next:".

## When Documentation is off

Skip every documentation step.
```

## 9. Card `projects/cards/docs-loop` (new entry in the array `cards`)

- name: `Docs: read, write, check`
- summary: `Read what is known before you start, document what you change, check before you finish.`

Rules:

```text
Before you plan or change code, call software_context for your paths and read the pages it lists.
After you change code, call docs_check with the changed paths and publish each required page with docs_write.
Start every feature, workflow, rule and overview page in plain words.
Mark what you could not confirm as inferred. Never state a guess as a fact.
Before you finish, call docs_check again until nothing is open.
Guide: guidance_get("projects/process").
```

## 10. Core contract (`projects-core` body, last paragraph; replaces the paragraph that starts "Docs are part of the work")

```text
Docs are part of the work, in three steps. Read: before you plan or change code, call software_context for your paths and read the pages it lists. Write: after you change code, run docs_check on your changed paths and resolve each requirement with docs_write or a specific no-impact reason; missing pages count as impact. Check: run docs_check again before session_end. Guides: guidance_get("projects/process"), guidance_get("projects/progressive-docs").
```

The MCP server instructions carry the same paragraph in place of their "Docs are part of the work" paragraph.

## 11. Template sections (`sdk/src/guidance/contracts.ts`)

Template `plan`, inserted after `phases`:

```text
key: documentation
heading: Documentation
synonyms: Docs, Documentation impact
use: recommended
purpose: The Software Entities this delivery changes, the pages each phase creates or updates, and each undecided question it settles, by Decision.
```

Templates `brief` and `brief-small`, inserted before `verification`:

```text
key: docs
heading: Docs you must publish
synonyms: Docs to publish, Documentation
use: recommended
purpose: The pages this worker must publish or update, by kind and unit key, and the Decisions that govern its code.
```

Template `report-implementation`, inserted after `walkthrough`:

```text
key: docs
heading: Documentation
synonyms: Docs, Docs published, Docs impact
use: recommended
purpose: Each page published or updated by unit key, each no-impact reason, and each question for a person.
```

All three sections have the use `recommended`, not `required`, and the use `disabled` for an organization whose Documentation module is off. On `execution_report_submit` the server appends the report's `docs` section itself, from the pages that Execution published and the no-impact reasons it recorded, under this line:

```text
Added by 876 from what this session published.
```

## 12. Orchestrator and worker defaults (`sdk/src/guidance/agent-instructions.ts`)

`ORCHESTRATOR_INSTRUCTIONS`: insert as a new line directly before the line that starts `Write the Plan so that someone with none of your context`:

```text
Before you plan, call software_context for the paths or the concept the delivery touches and read the pages it lists. When the user and the repository give no process of their own, a common shape for a delivery is in guidance_get("projects/process").
```

`WORKER_INSTRUCTIONS`: replace the line that starts `Docs are in scope:` with:

```text
Docs are in scope. Read first: the "What is known" part of brief_context lists the pages and Decisions for your paths. After you change code, run docs_check on your changed paths and resolve each requirement with docs_write or a specific no-impact reason. Missing pages count as impact. Pages that span workers belong to the orchestrator. Guide: guidance_get("projects/progressive-docs").
```

## 13. What 876 returns at each stage

Heading of the new block in `brief_context` and `execution_context`:

```text
What is known
```

Its lines, one per owning entity of the scope paths:

```text
{kind} {name}: {n} pages ({states}). Read: {unitKeys}.
Governed by: {decisionIds}.
Undecided here: {questions}.
Nothing is documented for these paths yet. The pages you write will be the first.
```

The documentation requirement of the tracking health checklist, by state:

```text
not-required: Docs: nothing required.
missing: Docs: {n} pages required at depth {depth}. Next: docs_check with your changed paths.
pending: Docs: {n} pages are missing required fields. Next: docs_write for {unitKeys}.
satisfied: Docs: nothing open.
```

`guidance_resolve` warning when the requirement is `missing` or `pending` at the boundary `completion`:

```text
code: DOCS_OPEN
message: Documentation is still open. Run docs_check with your changed paths and resolve each requirement before you finish.
```
