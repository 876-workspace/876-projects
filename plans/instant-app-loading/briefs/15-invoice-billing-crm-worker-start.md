# Worker start time in Invoice, Billing and CRM

Issue: INV-678 · Report: `plans/instant-app-loading/reports/15-invoice-billing-crm-worker-start.md`

## Objective

The three Workers behind an Invoice page start with much less work. Billing and CRM use under 300 ms of CPU from cold, and Invoice at most 60% of today's.

## Scope

Repository `876-workspace/876`.

- `apps/invoice/next.config.ts`, `open-next.config.ts`
- `apps/billing-api/src/worker.ts`, `src/index.ts`, route registration, `wrangler.jsonc`
- `apps/crm-api/` equivalents
- `scripts/workers/`

## Check first

- Billing's `worker.ts` counts requests per instance and loads the Express app on the first request. A 2026-12-23 sample: 60 of 100 requests were an instance's first, and one instance served 28.
- `plans/worker-cpu-and-typecheck/briefs/01-billing-api-isolate-reuse.md` and the billing startup report in `plans/codex-dots-batch-2-2026-12-18/reports/` cover earlier work. Do not repeat it.
- The medians measured were 749 ms (Billing), 409 ms (CRM) and 670 ms (Invoice).

## Requirements

### 1. Billing and CRM

1. Profile the first request: bundle with `wrangler deploy --dry-run --outdir`, then take a CPU profile of a cold `GET` in `wrangler dev`. Record the ten largest modules and the ten slowest functions.
2. Load by area. The Express app registers every route when it loads. Group routes by their first path part, and import a group when a request for it first arrives:

```ts
router.use('/invoices', lazyRouter(() => import('./modules/invoices/routes')))
```

   `lazyRouter` keeps the loaded router and never a pending promise across requests: two first requests may each import, and the module system makes the second one cheap. Errors from the import reach the normal error handler. The order of middleware, authentication, the acting person and permission checks must be the same as today for every route.
3. Build schemas, catalogs and OpenAPI descriptions on first use.
4. Check that both use the slimmed Prisma client the other Workers use, and the same Zod version.
5. Add Billing's instance count to CRM's worker, so both can be watched. Log no path parameters.

### 2. Invoice

Apply the Phase 14 steps that apply: page manifests, server Sentry, development pages, browser-only code in the server bundle, and the bundle check. Invoice wraps its config with the Sentry plugin, while Console uses a small server module on Workers. Take Console's approach only if errors still arrive with the same detail and scrubbing.

Requests for script files from an earlier release reach Invoice's Worker and get a 307 to sign-in, after 1 to 2 s of CPU (14 in 24 hours on 2026-12-24). Answer any missing file under `/_next/static/` with a plain 404 before the app loads, in all three web Workers. An open page then takes its existing reload path for a missing script.

### 3. Fewer cold starts per page

For the invoice list, one invoice and Home, list the requests to Billing and CRM made for one page view. Where two requests ask for the same record, make one. Where several small ones always go together, list them for a combined route; build it only if it is as small as Phase 11's settings route.

## Constraints

- Money calculations, transactions, idempotency keys, webhooks and scheduled jobs do not change.
- Every route keeps its checks and its response. Compare the full route list before and after.

## Tests

- A missing `/_next/static/` file gives 404 with no redirect, and the app is not loaded.
- The list of routes and their middleware order is equal before and after, produced by a script from the running app.
- A route in a lazily loaded group: signed out, wrong organization, missing permission and success give today's results.
- Two first requests at once to one group both succeed.
- A failing import gives a normal error answer, and the next request can succeed.
- Billing's and CRM's existing tests for every module whose registration moved.

## Verification

- Cold and loaded CPU before and after, from `wrangler dev`, ten runs each
- Typecheck of the three packages, and the bundle check for Invoice

## Acceptance criteria

- [ ] Cold CPU is under 300 ms for Billing and CRM, or the report shows what prevents it.
- [ ] Invoice's cold CPU falls to 60% of the first measurement or less.
- [ ] Routes, checks and answers are proved unchanged.
