# Phase 12: pilot with Invoice and Console

**Owner:** orchestrator. **Needs:** 02, 06–11 done; the user's go for each production step.

## Steps

1. Create `ReleaseUnit` rows (CLI or API) for: Invoice app, `@876/invoice`, Console app, `@876/console`, Core API,
   `@876/core`, `@876/account`, `@876/platform`, `@876/ui`, `@876/billing`, Billing API, `@876/work`, `@876/time`,
   `@876/crm`, `@876/communications`, `@876/storage`, `@876/telemetry`, `@876/data-protection`, `@876/widgets`,
   `@876/work-widget`, `@876/documents`, `@876/personalization`, `@876/projects-hosted`, Projects web, Projects API,
   `@876/projects`, MCP, CLI. Tag prefixes = package name or app key.
2. Changesets mode `pre enter alpha` in the monorepo; one real changeset per unit summarising its current state
   ("Initial development release.") so every unit has a pending entry.
3. `eight76 release prepare` + `publish` for `@876/core`, `@876/billing`, `@876/ui` and their dependencies at
   `0.1.0-alpha.0`; then Invoice and Console at `0.1.0-alpha.0`; deploy Invoice and Console to **staging** (Netlify
   draft) and record.
4. Scenarios, each with evidence in `reports/12-pilot-report.md`:
   - **F**: merge two small changes (docs-free code changes in `@876/billing`); `release status` shows them pending;
     production unchanged.
   - **C**: a change in `@876/core` merged; previews/tests only; no production deploy; Invoice and Console show
     "update available".
   - **D**: Invoice adopts and releases `0.1.0-alpha.1`; Console's bill of materials still shows the earlier
     `@876/billing`.
   - **E**: a staged breaking change (on a branch, not merged) produces a Goal listing every consumer.
   - **J**: Community flow on a local Projects instance with `local` providers.
5. First production release (`0.1.0`) of Invoice and Console only when the user decides; the notes are drafted with
   `release_notes_context` and approved by the user.
6. Bump the Cloud pin to the Community commit with the release features (Phase 16).
