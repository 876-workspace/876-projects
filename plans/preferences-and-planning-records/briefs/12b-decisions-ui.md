# Phase 12b: Decision chips, hover cards, record page and log

Size: M. Worker: **Claude Code Sonnet subagent, medium effort** (touches the shared Markdown renderer used everywhere). Index: `briefs/12-ui.md`. Depends on Phase 04 (accepted).

## Goal

Decisions read as first-class records:
- `[[decision:…]]` anywhere Markdown is rendered becomes a chip with a hover or tap card;
- each Decision has a record page with content, links, history and impact;
- the project Decisions page gains an "All" log with filters.

Nothing is shown to people without read access. Proven by the component tests below.

## Context

- Shared renderer: `src/components/ui/components/markdown.tsx`, which exports `Markdown({ content, className })` using `react-markdown` with `remarkGfm`, `rehypeHighlight` and custom `components` (`pre`, `table`). Find its users (`grep -rln "components/markdown" src | head`). The change applies everywhere.
- Mention syntax: `parseDecisionMentions` (`@876/projects/decision-mentions`, 04c). Forms: `[[decision:D08]]`, `[[decision:8]]`, `[[decision:PLAN-KEY/D08]]`.
- Decision APIs (SDK, 04e): `decisions.retrieve`, `decisions.byNumber(org, planId, number)`, `decisions.references.list`, `decisions.history`, `decisions.impact`, and the project list with `status[]`. Plan lookup by key: `projects.plans` (find a retrieve or list by key method).
- Existing project Decisions page: `src/app/(app)/projects/[projectId]/decisions/page.tsx` (inbox with proposed, accepted and replaced lists) and `src/features/projects/decisions/decision-inbox-view.tsx`.
- Access: pages call `requireAppAccess({ module: 'delivery', permission: 'projects.view' })` and `requireProjectsContext()`. A client-side lookup goes through a Next route handler that performs the same checks (pattern: `src/app/api/modules/[module]/route.ts` with `requireApiPermission`; use the read permission `projects.view`).
- Design system: `src/design-system/` (find a popover or hover-card primitive: `grep -rln "Popover\|HoverCard" src/design-system | head`). Use what exists; do not add a dependency.

## Scope

You may change only:

- `src/components/ui/components/markdown.tsx`
- `src/features/decisions/` (new: `remark-decision-mentions.ts`, `decision-chip.tsx`, `decision-card.tsx`, `decision-record-view.tsx`, `decision-log.tsx`, tests)
- `src/app/api/decisions/resolve/route.ts` (new)
- `src/app/(app)/projects/[projectId]/decisions/[decisionId]/page.tsx` (new)
- `src/app/(app)/projects/[projectId]/decisions/page.tsx` (add the log tab)
- `src/features/projects/decisions/decision-inbox-view.tsx` (display ids and links only)

## Steps

1. **Remark plugin** `remarkDecisionMentions()`. It visits text nodes, splits them on the mention regex (the same pattern as `parseDecisionMentions`; import the regex source from the SDK module, or export it there if it is not exported, and note it), and replaces each match with an mdast `link` node whose `url` is `decision:<planKey or ''>/<number>` and whose child text is the original label without brackets (`D08` or `PLAN/D08`). Do not touch code or inlineCode nodes.
2. **Renderer**: add the plugin to `remarkPlugins`. In `components`, map `a` so that hrefs starting with `decision:` render `<DecisionChip planKey={…} number={…} label={…} />`, and other links render as before (keep the existing `urlTransform` behaviour). `urlTransform` must allow the `decision:` scheme. Check `safeUrl`, and extend it to pass `decision:` through unchanged.
3. **Resolve route** `GET /api/decisions/resolve?planKey&number&projectId`:
   1. Check access.
   2. Find the Plan by key within the project (when `planKey` is empty, the chip's context plan is unknown, so search project-scoped numbering through the project list filtered by number).
   3. Call `byNumber`, and return `{ id, displayId, planKey, title, status, decisionMarkdown (first 400 characters), supersededBy: { displayId } | null, href: /projects/<projectId>/decisions/<id> }`.

   404 when not found. The chip needs `projectId`: provide it through a React context `DecisionContext` (`{ projectId?: string }`) that project pages set. Without a project, the chip renders plain text without a card.
4. **`DecisionChip`** (client): a small pill with the label. It fetches the resolve route on first hover or focus, on desktop and via keyboard, and on tap on mobile. It shows `DecisionCard`: displayId and title, a status badge, the excerpt, the supersede notice `Superseded by {displayId}.`, and a link `Open decision`. Loading state: `Loading…`. Not found or forbidden: `Decision not available.`. It has `aria-label="Decision {label}"` and the card is `role="dialog"` with focus return. These strings are user-facing; copy them exactly.
5. **Record page** `/projects/[projectId]/decisions/[decisionId]`, with sections:
   - **Overview**: displayId, title, status, decided by and at, provenance (`Imported from {sourceRef}` when imported);
   - **Decision**: Context, Decision, Rationale, Alternatives (list), Consequences and Verification, each when non-empty, rendered with `Markdown`;
   - **Links**: references and referenced-by, with labels per target type; code paths shown as `repository path`;
   - **History**: revisions, newest first, with notes and the supersede chain;
   - **Impact**: the impact response grouped by type, with the empty text `Nothing links to {displayId} yet.`.

   Reuse the project breadcrumb and tabs as the existing Decisions page does.
6. **Log tab**: on the Decisions page, add a tab `All decisions` next to the inbox, listing every status with filters for status (multi-select) and plan (select, from the plans in the list). Each row shows `PLANKEY/D08`, title, status and decided date, and links to the record page. In the inbox view, show display ids before titles and link titles to the record page.

## Tests to write

1. Remark plugin: the three forms become links with the right url and label; mentions inside code are untouched.
2. `DecisionChip`: renders the label, fetches on hover, shows the exact strings for loaded, superseded and unavailable states, and works with the keyboard.
3. The resolve route enforces access and returns 404 for unknown numbers.
4. The record page renders the sections present and hides empty ones; the impact empty text is exact.
5. The log filters by status.

## Done when

- `pnpm exec vitest run src/features/decisions src/components/ui/components src/app/api/decisions "src/app/(app)/projects/[projectId]/decisions"` passes (adjust the paths to the test files that exist). Observed.
- The existing Markdown tests elsewhere still pass: `pnpm exec vitest run src/components`. Observed.

## Report

`plans/preferences-and-planning-records/reports/12b-decisions-ui-report.md`. Worker block: `claude-code / claude2 / sonnet / medium`.
