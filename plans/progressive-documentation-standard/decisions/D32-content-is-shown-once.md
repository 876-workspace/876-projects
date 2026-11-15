---
id: D32
status: accepted
date: 2026-11-14
---

# D32: Each thing on a page is shown once, and nothing empty is shown

## Context

The owner: "a lot of it kind of looks empty." PROJ's "Projects MCP server" page shows a heading "Structured fields" with Purpose, Users and Capabilities, and then the sections Purpose, Quickstart, Capabilities and Boundaries again, the second Purpose being "MCP adapter over the Projects API." (screenshot, 2026-11-14).

Why it happens: every template has `fields` and `sections` (`sdk/src/docs-templates.ts`). `docs_write` stores the fields as JSON in a section keyed `fields` titled "Structured fields", and the prose sections separately. `DocsDetail` (`src/features/docs/components/docs-data.tsx`) renders every section in order, the `fields` section through `DocsFields`. A field and a section that say the same thing are rendered twice. Seven PROJ pages have `{}` as their fields and still show the heading. Several prose sections say only "See fields." The five root stubs have no sections at all and are listed first in the menu. Every page shows "Audience: developer" and a "Draft" pill.

Field and section names match for most templates once case and spacing are ignored (`failureBehaviour` and "Failure behaviour"); the rest need a stated home (table below).

## Decision

- **One block per section.** A page renders its template's sections in order. Each block shows, under the section's title: first the fields that belong to that section (rendered by `DocsFields`), then the section's prose, unless the prose is a placeholder or repeats a field. There is no "Structured fields" heading.
- A field belongs to the section whose name equals the field's name after lower-casing and removing everything but letters; otherwise to the section in this table. The table is stored as a `section` property on each template field in `sdk/src/docs-templates.ts`, so the reader does not guess:

| Kind | Field → section |
| ---- | --------------- |
| overview | users → Purpose |
| architecture | dependencies → Containers |
| module | purpose → Responsibility; entryPoints, exports → Public surface |
| endpoint | method, path, requestBody → Request; auth, permissions, dataScope → Authentication; params → Parameters |
| data-model | name → Fields |
| component | import → Usage; a11y → Accessibility |
| cli-command | args → Arguments; env → Environment |
| error | code, namespace, status → Meaning; thrownBy → Causes; retryable → Retry behavior |
| event | name → Payload; producer, consumers → Producers and consumers; ordering → Delivery |
| job | inputs, outputs → Inputs and outputs; idempotency → Retries; failureRecovery → Recovery |
| how-to | goal → Prerequisites |
| feature | purpose, actors → Overview; entryPoints, behaviour → How it works; dependsOn → Dependencies |
| workflow | participants, steps → Sequence; idempotency → Failure paths |
| business-rule | status, triggers → Rule; inputs, outcome, formula → Inputs and outcome; enforcedAt → Where it is enforced |
| integration | provider, direction → Purpose; auth → Authentication; config → Configuration |
| sdk-resource | name, package, description → Overview; object → The object; events → Methods |
| sdk-method | resource, signature, since → Usage |
| metric | key, category, unit → Definition; source → How it is computed; owner, dataScope → Where it is shown |
| analytics-report | key, owner, category, dataScope, definition, source → What it answers |

  Templates added or rewritten later (Phase 2) state `section` for every field.
- **Placeholders are not shown.** A prose section is a placeholder when, after trimming, it is empty, is `{}`, or starts with "See " and has fewer than twelve words.
- **Repeats are not shown.** A prose section repeats a field when its text, lower-cased with punctuation, backticks and repeated spaces removed, equals or is contained in the text of a field in the same block.
- **Empty is not shown.** A field with no value (empty string, empty list, `{}`, `null`) is not rendered. A block with nothing left is not rendered, and neither is its entry in the table of contents.
- **Stubs are not shown to readers.** A page whose `unitStatus` is `stub`, or that has no published revision, or whose blocks are all empty, does not appear in the reader's menus, doc sets, search results or previous and next links. Maintain still lists it.
- The reader does not show "Audience: developer" or any audience line, and does not show the "Draft" pill. The trust line (D15, Phase 8b) is the one place at the top that says how far the page was checked.
- **About this page.** Sources, revisions, publication evidence ("Observed in workspace · Not committed"), section review state ("Orientation — unreviewed") and the "Why it is this way" panel move out of the reading flow into one collapsed block `About this page` at the end of the article, above previous and next. The footer keeps only `Updated {date}`.
- **Page actions.** Every page has `Copy as Markdown` and `View as Markdown` beside its title: the page's rendered blocks as one Markdown document (title, summary, then each block), so a person can paste it into an assistant and an agent can read it whole.
- The fallback heading "Documentation" and the category cards under it are removed.
- Pages whose entity is unknown are never grouped under a folder path. Until the catalog exists (Phase 16) they are listed under `Other pages`; after it, by D27.

## Revisions

- 2026-11-14, after comparing with the ChatGPT plan (`research/2026-11-14-chatgpt-plan-comparison.md`): added `About this page` and the page actions. Not adopted: Ask AI on the page (a model on the server is out of scope, §9).

## Why

A page that says the same thing twice, or shows empty headings, reads as unfinished even when its content is good. The fields are the structured truth; prose is kept only when it adds to them.

## Rejected

- Showing only fields, never prose: several pages (S3 storage, Guidance admin) carry their best explanation in prose.
- Showing only prose: the fields hold the lists and tables that make reference pages scannable.
- Fixing this only by rewriting pages: the template structure would keep producing the same duplication.
