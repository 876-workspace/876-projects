# Independent Home sections in Invoice

Issue: INV-677 · Report: `plans/instant-app-loading/reports/13-invoice-home-sections.md`

## Objective

Invoice Home shows its heading at once and each tile as its own data arrives. Figures do not change.

## Scope

Repository `876-workspace/876`.

- `apps/invoice/src/app/(app)/page.tsx`, `_components/insight-renderers`, `_lib/home-context`
- `packages/ui/src/dashboard/` only if a tile cannot have its own boundary there
- `apps/console/src/app/(app)/_components/home-tiles` (check only)

## Check first

`OverviewPage` awaits, in order: permission; context; the Billing client; then access, finance access, parameters, report preferences and layouts together; then currencies; then setup progress and roles. Only then does it return.

## Requirements

| Part | Waits for |
| --- | --- |
| Heading and frame | the access check only |
| Period control | report preferences and currencies, in its own boundary with a control-sized skeleton |
| Dashboard grid | layouts and finance access, in its own boundary with the default tiles as skeletons |
| Each tile | its own data, in its own boundary and error boundary |
| Setup checklist | setup progress; takes no space when there is none, so load it below the heading without moving the grid afterwards, or keep its place until known |
| Edit and customize controls | roles; the button shows disabled until ready |

- Start the reads together where they do not depend on each other. Currency needs preferences. Roles need the layouts' `canManageDefaults`.
- Count Billing requests for a default Home before and after. A burst of them can each start a cold Billing instance. Where several tiles ask for the same report with the same period and currency, share one request with `cache()` and primitive arguments.
- `finance.status !== 'ok'` keeps its message, and no tile shows zero for a figure it could not read.
- The page and the grid must use the same currency and period: resolve them once and pass them on.
- Check Console Home for the same faults. It already streams; if a tile holds back another, fix it with the same pattern and note it.

## Constraints

- Amounts stay in their exact types and formats. No arithmetic moves to the browser.
- The person's saved layout decides the order. Do not show a default order and then rearrange: keep skeletons until the layout is known.

## Tests

- Heading renders with every other read pending.
- Each tile pending or failing leaves the others alone.
- Figures for a fixture match the current page for three periods and two currencies.
- A repeated report is requested once.
- A person without `reports:read` sees today's result.

## Verification

- Invoice Home and dashboard tests, `@876/ui` dashboard tests if changed, and both typechecks

## Acceptance criteria

- [ ] The heading waits only for the access check.
- [ ] Each tile loads and fails alone.
- [ ] Figures are unchanged, proved by a test.
