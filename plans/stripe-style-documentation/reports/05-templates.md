# Phase 5 report: templates and page kinds

2026-11-16 · Claude Opus (orchestrator session, implemented in place at the owner's request: "implement the first wave here") · Run `imprun_81e630ef23cb438ea4134ab3491b3a7e`, Brief `impbrf_1ef1b48676654f498e1d00b19e0c26b9`.

## Summary

Every template field now carries a `tier` and a reader `label`. Seven kinds follow D10's section shapes, the `message` kind exists and sits in Knowledge base under "Emails and messages", `regions` and `dataHandling` exist where D15 puts them, and `compactDocsTemplate()` returns the verbatim shape, the kind's good and bad example, and the checklist before the field list. `sidebarLabel`, `regions` and an endpoint's `audience` are validated page fields, so no migration is needed. The 'Live' archetype group is removed.

## Files changed

- `sdk/src/docs-templates.ts`: `DOCS_FIELD_TIERS`, `DocsTemplateField.tier/label/optional`, field meta in `FieldSpec`, `COMMON_FIELDS.sidebarLabel`, `message` kind and template, D10 sections and new fields, `compactDocsTemplateFields()` (the budgeted field list) and `compactDocsTemplate()` (guidance + field list), `DocsSet.kindGroups`, `missingDocsFields` skips optional fields.
- `sdk/src/docs-page-shapes.ts` (new): `DOCS_PAGE_SHAPES`, `DOCS_PAGE_EXAMPLES`, `DOCS_WRITE_CHECKLIST`, generated from `guidance/agent-text.md` §3–5.
- `sdk/src/types/docs-units.ts`: `docsUnitMetaFieldSchemas` and a `superRefine` on `docsUnitInputSchema`.
- `sdk/src/docs-vocabulary.ts`: `DOCS_KIND_LABELS.message` = "Email or message" (exhaustive record; needed for the new kind).
- `sdk/src/docs-archetypes.ts` and its test: 'Live' removed from `projects-app`.
- `sdk/src/docs-templates.test.ts`: budget measured on the field list; new tests below.

## Decisions applied

D05 (tiers, labels), D06 (`sidebarLabel`), D07 (`audience`), D10 (shapes, `message`, examples, checklist), D15 (`regions`, `dataHandling`).

## How it works now

- A template field is declared as before, with an optional last element `{ tier, label, optional }`. Tier defaults to `reader`.
- Every kind also gets `sidebarLabel` (maintainer tier, optional, extensive) so a page of any kind can carry its short menu label.
- Optional fields (`sidebarLabel`, `regions`, `audience`) are never reported missing, so old pages do not become incomplete because of them.
- New fields are `extensive` (only required when a Project asks for extensive docs), except where the decisions say `standard`: `failures` on `how-to` and `integration` (D10), `dataHandling` on `integration`, `permissions` and `data-model` (D15). These four `standard` fields make existing pages of those kinds report the field as missing the next time a code change asks for that page. That is the intended effect, and nothing is written to stored pages.
- `compactDocsTemplate(kind, depth)` = shape (when the kind has one) + example (business-rule, endpoint, how-to) + checklist + field list. The 2400/700 budget applies to the field list (`compactDocsTemplateFields`).
- `sidebarLabel`, `regions` and `audience` are stored in the page's `fields` (the fields section already holds JSON fields). `docsUnitInputSchema` refuses a `sidebarLabel` over 35 characters, `regions` that are not ISO 3166 alpha-2 codes or `all`, and `audience` on a kind other than `endpoint`, with the path `fields.<name>`.

## Tier assignments

| Kind | reader | detail | maintainer |
| ---- | ------ | ------ | ---------- |
| `overview` | `purpose` "What it is", `users` "Who uses it", `capabilities` "What it does", `parts` "What it is made of", `dependsOn` "What it depends on", `ownsData` "Data it owns", `quickstart` "Quickstart", `boundaries` "What it does not do", `status` "How mature it is" | — | `sidebarLabel` "Menu label" (optional) |
| `architecture` | `context` "Where it sits", `containers` "Parts", `dependencies` "What it depends on", `constraints` "Rules the structure keeps", `dataOwnership` "Who writes each kind of data", `decisions` "Decisions behind it" | `dataFlow` "How data moves" | `sidebarLabel` "Menu label" (optional) |
| `module` | `purpose` "What it is responsible for", `entryPoints` "Where work starts", `dependencies` "What it uses", `exports` "What it offers", `invariants` "What always holds" | — | `sidebarLabel` "Menu label" (optional) |
| `endpoint` | `method` "Method", `path` "Path", `auth` "Who can call it", `dataScope` "Which records it reaches", `params` "Parameters", `requestBody` "Request body", `responses` "Returns", `errors` "Errors", `sideEffects` "What else happens", `example` "Example" | `permissions` "Permissions" | `audience` "Audience" (optional), `sidebarLabel` "Menu label" (optional) |
| `data-model` | `name` "Name", `fields` "Attributes", `relations` "Related objects", `constraints` "Rules each record follows", `dataHandling` "What we store" | `indexes` "Indexes" | `sidebarLabel` "Menu label" (optional) |
| `symbol` | `signature` "Signature", `parameters` "Parameters", `returns` "Returns", `throws` "Errors it raises", `example` "Example" | — | `sidebarLabel` "Menu label" (optional) |
| `component` | `import` "Import", `props` "Props", `parts` "Parts", `variants` "Variants", `a11y` "Accessibility", `utilities` "Utilities" | — | `sidebarLabel` "Menu label" (optional) |
| `cli-command` | `usage` "Usage", `args` "Arguments", `flags` "Flags", `exitCodes` "Exit codes", `env` "Environment variables" | — | `sidebarLabel` "Menu label" (optional) |
| `config` | `keys` "Settings", `regions` "Applies in" (optional) | — | `sidebarLabel` "Menu label" (optional) |
| `error` | `code` "Code", `status` "HTTP status", `meaning` "What it means", `causes` "Why it happens", `resolution` "How to fix it", `retryable` "Can you retry" | `namespace` "Namespace", `thrownBy` "Where it's raised" | `sidebarLabel` "Menu label" (optional) |
| `event` | `name` "Name", `payload` "Payload", `producer` "Sent by", `consumers` "Received by", `delivery` "Delivery", `ordering` "Order", `example` "Example" | — | `sidebarLabel` "Menu label" (optional) |
| `job` | `trigger` "What starts it", `inputs` "Inputs", `outputs` "Outputs", `retries` "Retries", `idempotency` "Running it twice", `failureRecovery` "When it fails" | — | `sidebarLabel` "Menu label" (optional) |
| `concept` | `definition` "What it means", `invariants` "What always holds", `relationships` "Related ideas", `examples` "Examples" | — | `sidebarLabel` "Menu label" (optional) |
| `how-to` | `goal` "What you will do", `prerequisites` "Before you begin", `steps` "Steps", `verification` "Check it worked", `troubleshooting` "Common problems", `failures` "When something goes wrong", `testIt` "Test it" | — | `sidebarLabel` "Menu label" (optional) |
| `decision` | `status` "Status", `context` "Context", `decision` "Decision", `consequences` "Consequences", `alternatives` "Alternatives considered" | — | `sidebarLabel` "Menu label" (optional) |
| `feature` | `purpose` "What it is", `actors` "Who uses it", `entryPoints` "Where to find it", `behaviour` "How it works", `preconditions` "Before you start", `options` "Options", `effects` "What it changes", `businessRules` "Rules it follows", `failures` "When it fails", `dependsOn` "What it is built on", `limits` "Limits", `variants` "Variants", `related` "Related", `checkItWorks` "Check it works", `examples` "Examples" | `permissions` "Permissions" | `sidebarLabel` "Menu label" (optional) |
| `workflow` | `purpose` "What it is", `trigger` "What starts it", `participants` "Who takes part", `steps` "Steps", `sideEffects` "What else happens", `failurePaths` "When a step fails", `idempotency` "Running it twice", `completion` "When it is done", `notAllowed` "Changes that are not allowed", `badges` "Badges in the app", `regions` "Applies in" (optional), `dataHandling` "What we store" | — | `sidebarLabel` "Menu label" (optional) |
| `business-rule` | `purpose` "What it is for", `rule` "Rule", `outcome` "Outcome", `triggers` "When it applies", `edgeCases` "What can go wrong", `workedExample` "Worked example", `cases` "Cases and outcomes", `userExperience` "What the user sees", `regions` "Applies in" (optional) | `inputs` "Values it reads", `formula` "Calculation", `enforcedAt` "Where it's checked" | `status` "Rule status", `openQuestions` "Open questions", `sidebarLabel` "Menu label" (optional) |
| `integration` | `provider` "Provider", `direction` "Direction", `purpose` "What connecting does", `operations` "What it does with the provider", `auth` "How it signs in", `dataShared` "Data shared", `failureBehaviour` "What happens on failure", `limits` "Limits", `failures` "When the connection breaks", `dataHandling` "What we store", `disconnect` "Disconnect" | `config` "Settings it needs" | `sidebarLabel` "Menu label" (optional) |
| `sdk-resource` | `name` "Name", `package` "Package", `description` "Description", `object` "The object", `methods` "Methods", `events` "Events" | — | `sidebarLabel` "Menu label" (optional) |
| `metric` | `owner` "Owner", `category` "Category", `unit` "Unit", `dataScope` "Which records it counts", `definition` "What it measures" | `key` "Key", `source` "Where it is computed" | `sidebarLabel` "Menu label" (optional) |
| `analytics-report` | `owner` "Owner", `category` "Category", `dataScope` "Which records it covers", `columns` "Columns", `filters` "Filters", `definition` "What it answers" | `key` "Key", `source` "Where it is computed" | `sidebarLabel` "Menu label" (optional) |
| `sdk-method` | `resource` "Resource", `signature` "Signature", `parameters` "Parameters", `returns` "Returns", `errors` "Errors", `examples` "Examples", `since` "Available since" | — | `sidebarLabel` "Menu label" (optional) |
| `ui-surface` | `purpose` "What it is for", `route` "Where to find it", `audience` "Who uses it", `regions` "Layout", `actions` "Actions", `states` "States", `dataShown` "What it shows", `screenshots` "Screenshots" | — | `sidebarLabel` "Menu label" (optional) |
| `permissions` | `subject` "What is protected", `roles` "Roles", `dataScope` "Which records each role reaches", `grid` "What each role can do", `invariants` "Rules that always hold", `dataHandling` "What we store" | `grants` "Permission keys", `enforcedAt` "Where it's checked" | `notEnforced` "Hidden but not checked", `sidebarLabel` "Menu label" (optional) |
| `runbook` | `service` "Service", `deploy` "Deploy", `rollback` "Roll back", `health` "Health", `dependencies` "What it depends on", `failures` "Known failures" | `config` "Settings" | `sidebarLabel` "Menu label" (optional) |
| `quickstart` | `goal` "What you will do", `prerequisites` "Before you begin", `steps` "Steps", `result` "What you will have", `next` "Next" | — | `sidebarLabel` "Menu label" (optional) |
| `message` | `channel` "Channel", `trigger` "When it is sent", `recipients` "Who receives it", `contents` "Contents", `variables` "Template variables", `toggle` "Turn it on or off", `deliveryStatuses` "Delivery statuses", `failures` "When delivery fails", `duplicates` "Sending twice", `attachments` "Attachments", `example` "Example", `regions` "Applies in" (optional) | — | `sidebarLabel` "Menu label" (optional) |

## New sections (D10)

| Kind | Sections |
| ---- | -------- |
| `business-rule` | In plain words · Rule · When it applies · Worked example · Cases and outcomes · What the user sees · What can go wrong · How it's built · Open questions |
| `workflow` | In plain words · Lifecycle · Statuses · Changes that are not allowed · Badges in the app · What else happens · When something fails · What we store · Example · See also |
| `how-to` | Before you begin · Steps · What happens next · When something goes wrong · Test it · See also |
| `integration` | What connecting does · Limits · Connect · Permissions we ask for · What we store · Disconnect · When the connection breaks · See also |
| `message` | When it is sent · Who receives it · Channel · Contents · Attachments · Turn it on or off · Delivery statuses · When delivery fails · Sending twice · Example |
| `permissions` | What each role can do · Rules that always hold · Which records each role reaches · What we store · Where it's checked |
| `endpoint` | Request · Parameters · Returns · Errors · Side effects · Example · See also |
| `data-model` | Fields · Relations · Indexes · Constraints · What we store |

"In plain words" stays first where a kind has `purpose`, because the web places `purpose` there. "Open questions" stays for the maintainer-tier field. `data-model` keeps "Fields" and "Relations", because `docs-page-view.ts` hard-codes them (Phase 2/4 may rename to "Attributes").

## Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `cd sdk && npx vitest run --maxWorkers=2` | 217 files, 2149 tests passed | observed |
| `cd apps/api && npx vitest run --maxWorkers=2 src/modules/docs` | 32 files passed, 4 skipped (DB suites), 316 tests passed | observed |
| `npx vitest run --config vitest.config.ts --maxWorkers=2 src/features/docs "src/app/(app)/projects/[projectId]/docs" src/features/projects/docs` | 34 files, 201 tests passed | observed |
| `cd mcp && npx vitest run --maxWorkers=2 src/docs-unit-tools.test.ts src/docs-init-tool.test.ts src/docs-collector-tools.test.ts src/tool-snapshot.test.ts` | 4 files, 25 tests passed | observed |
| `tsc -p <scratch tsconfig>` over the five changed SDK files and their imports (21 files) | exit 0 | observed |
| `cd sdk && npx tsc -p tsconfig.json --noEmit` (whole SDK) | JavaScript heap out of memory at about 2 GB | could not run here |
| Verbatim check: each installed block compared with the `text` fences of `guidance/agent-text.md` | 12 of 12 identical | observed |

New tests: every field has a tier and label (all 28 kinds); code facts are `detail` and quality facts `maintainer`; D10 sections; new fields and levels; an old `business-rule` page with only old fields is complete at `standard` and every field still has a section; optional metadata never counts as missing; `message` fields, placement, group title, entity shape; a `message` page validates; `compactDocsTemplate('business-rule','standard')` contains the shape, the good and bad example and the checklist in order and ends with the field list; kinds without an example get none; `sidebarLabel` 35/36 characters; `regions` codes; `audience` only on `endpoint`.

## Deviations

- **Page metadata lives in `fields`, not top-level unit keys.** Brief step 7 asks for optional fields "in the unit input schema". They are validated there, as keys of `fields`, because the fields section already stores them (no migration) and Phase 3 reads them from page fields. No migration file was written.
- **`sidebarLabel` is on every kind**, not only `endpoint`, because D06 lets any page carry it. It is `maintainer` tier so the article never shows it.
- **`workflow.dataHandling` is `extensive`**, not `standard`: D15 limits it to sign-in and secret workflows, and a `standard` field would make every workflow page incomplete.
- **New field descriptions** (for example `cases`, `failures`, `dataHandling`) are not in `agent-text.md`; the orchestrator wrote them from D10 and D15's wording.
- **`ui-surface.regions`** already means screen regions; it is unchanged. Country `regions` exists on `business-rule`, `workflow`, `message` and `config` only.

## Left for other phases

- Phase 2 renders by `tier` and `label`; it should hide `sidebarLabel` and `audience` (maintainer tier) and show `regions` as "Applies in: …".
- Phase 3 reads `fields.sidebarLabel` and `fields.audience`, and uses `DocsSet.kindGroups` to put `message` pages under "Emails and messages".
- Phase 6: `docs_check` now receives the checklist inside each kind's template; D09 says to show it once, so the MCP result should print it once.
- Phase 4/2: `docs-page-view.ts` still names `data-model` sections "Fields" and "Relations"; with methods present its override list omits "What we store".
