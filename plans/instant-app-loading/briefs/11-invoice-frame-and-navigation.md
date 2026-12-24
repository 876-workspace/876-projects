# Streamed frame and navigation feedback in Invoice

Issue: INV-675 · Report: `plans/instant-app-loading/reports/11-invoice-frame-and-navigation.md`

## Objective

Invoice's first bytes carry its themed frame skeleton, a tapped destination answers at once, and access is still confirmed before any financial content. Follow D04, D05, D06 and D08.

## Scope

Repository `876-workspace/876`.

- `apps/invoice/src/app/layout.tsx`, `src/app/manifest.ts`, `src/app/(app)/layout.tsx`
- Section layouts under `src/app/(app)`: invoices, customers, quotes, items, payments, expenses, sales receipts, recurring invoices, credit notes, refunds, price lists, requests, time tracking, sales, settings
- `apps/invoice/src/components/shell/`, `src/components/providers/pwa-provider.tsx`
- `apps/invoice/src/lib/auth/context.ts`, `access-context.ts`, `src/lib/clients/platform-app.ts`, `src/lib/modules/`
- `apps/invoice/src/instrumentation-client.ts`, `apps/invoice/worker.ts` (new), `wrangler.jsonc` (`main` only)

## Check first

- `AppLayout` awaits the session, context, then access, finance access and features together, then modules, the timer, and branding, regional and money settings.
- `InvoicesLayout` awaits `requireAppPermission`, `requireEnabledInvoiceModule`, `loadResourceViews` and `canExportInvoiceData` in order.
- There is no `src/app/(app)/loading.tsx`, although INV-440 lists one as done.
- `getInvoiceContextResult` and `resolvePlatformAppId` both read the subscription; check whether they share it.

## Requirements

### 1. Frame

- Root layout: `FirstPaintStyle` with Invoice's page background. The viewport uses a fixed `#0a0a0a`; replace it with light and dark values from the same constants, and use the dark one in the manifest.
- `AppLayout` checks for the session cookie without a network call, redirects a visitor without one as today, then streams `InvoiceFrameSkeleton` and renders `SignedInInvoice` inside Suspense with today's checks.
- Pages keep their own guards. Add the page-guard test from Phase 2 and fix every page or layout that relied on the parent.
- Show no organization name, logo or brand colour before access. When branding arrives after the frame, only the brand accents may change, not the layout.

### 2. Reads that must not hold the frame

| Read | After |
| --- | --- |
| Timer and its daily limit | a promise read by the timer control; the control keeps its space |
| Branding | default brand first, then the organization's |
| Regional and money settings | see below |
| Widgets and features | part of access; stays |

Money and dates must never appear in a default format and then change. Pages that show amounts already read these settings through their own cached functions: check that. The providers in the shell may take promises only if every consumer waits for the real value. If one does not, keep that setting in the frame's wait and start it at the beginning.

### 3. Read order

Use Core's combined access request from Phase 20, as Projects does in Phase 3. Record the rounds before the frame, then bring them to at most two beside the session: read the subscription once, start the user and membership reads together, keep the platform app id in memory, and start access, finance access, features and settings as soon as the organization is confirmed.

The settings come from Billing in three requests: branding, regional and money. Each can start its own cold Billing instance. If Billing already has a route that returns them together, use it. If not, add one read route in Billing with an SDK method, following its neighbours, which returns the same three values from the same services.

### 4. Section layouts

For each section layout:

- Start independent checks together. Module state is part of the access context, so the module guard should cost nothing after the permission check.
- Permission and module checks stay in front of content.
- Saved views and the export permission move behind a boundary, or go to the parts that use them as promises. The section heading and frame do not wait for them.
- A list must still apply the person's default view on first paint: keep the rows' skeleton until the view is known, rather than showing the wrong rows.

### 5. Navigation

- Route list from `nav-config.ts` with every main destination, plus customer, invoice, quote, item, request, expense and payment records, forms, reports and settings. Reuse `CollectionLoadingSkeleton`; it reads the saved view from context, so give the route list a version that uses the default columns.
- Invoice lists stay in place while a record opens beside them on wide screens. Opening a record from its own list must not replace the list: on wide screens the skeleton covers the record panel only, on phones the whole page. Add that as a rule in the shared region if it is missing.
- Add `src/app/(app)/loading.tsx` and one per main section, all from the route list. Follow the stacking rule and run `scripts/check-app-structure.mjs`. A `loading.tsx` does not cover the layout beside it, so the section above needs one that does.
- `useNavigationTarget()` for the active item, `MainNavigationLink` for main navigation, `prefetch={false}` for record links in lists.

### 6. Dropped connections

Use `@876/ui/connection-recovery` in Invoice's error pages, and add a `/api/client-errors` route with the same limits and fields. A form with unsaved text is never reloaded by it.

### 7. Timing

Add `apps/invoice/worker.ts` with `withWorkerTiming`. Send the new timings through the existing PostHog setup with route patterns only: no names, ids, amounts or addresses.

## Constraints

- No change to any amount, currency, permission or module result.
- No customer or financial value in the skeleton.
- Unsaved form text survives an abandoned move.

## Tests

- Layout tests for each redirect case; nothing inside renders before access.
- Timer, branding and saved views pending or failing: the frame renders.
- Amounts never render in a default format first.
- Each section layout: checks start together; a refused permission and a disabled module give today's result.
- Opening a record beside its list keeps the list on wide screens.
- Billing's combined settings route, if added: the same values as the three routes, and another organization is refused.

## Verification

- Invoice tests for the changed folders, its typecheck, `scripts/check-app-structure.mjs` and `scripts/check-rsc-boundaries.mjs`
- Billing tests and typecheck if a route was added

## Acceptance criteria

- [ ] First bytes hold the themed frame skeleton.
- [ ] At most two rounds of reads before the frame, beside the session.
- [ ] The tapped item is active at once; a matching skeleton shows after 80 ms when the page is not ready.
- [ ] Every page has its own access check, enforced by a test.

## Release note for the orchestrator

If Billing gained a route, deploy Billing before Invoice.
