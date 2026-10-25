# Issues parity plan review — PROJ-33

Outcome: completed at `main@96f01d0b`. Projects Execution Report `agexrpt_2cbc0e088ac14a009ab0490cd610fbfa` was submitted final, then session `agex_cff946c085184fc2bf58ac9ac53a06c5` ended completed.

## Files written

- `docs/delivery/issues-parity/plan.md` — verified baseline, architecture corrections, path crosswalk, nine dependency-ordered PRs, acceptance criteria and three open questions.
- `docs/delivery/issues-parity/review.md` — ranked findings with plan section, source line and plan change.
- `.876/delivery/reports/issues-parity-plan-review.md` — this local record.

## Key decisions

- Extend existing `src/server/modules/issues/issues.service.ts` and its transactional events/outbox; do not create a second mutation service or event bus.
- Keep `blocked` derived on read. Add a client-facing Issue revision only after preserving the existing server row-lock retry behavior.
- Treat existing `duplicates` rows as directionally ambiguous; decide canonical representation before mark-duplicate migration. Decide rank scope before drag ordering. Respect the current Team-required rollout flag and tenant-scoped workflow states.
- Reuse existing search, command palette, row navigation, status control, relation UI, record attachments, reminders, development links, Runs and Executions. Build missing Issue selection and atomic bulk operations.
- Preserve the original clean-room boundary and product defaults except where code requires an explicit decision. Do not reintroduce retired Live views or native checklists.

## Verification limits

Static source, schema, docs and recent git history were inspected. No database contents, deployed runtime, browser behavior, Core flag catalog, Storage objects or external provider state were verified. No tests, migrations or servers were run. `pnpm exec prettier --check` reported Markdown table formatting differences in both deliverables; whitespace diff checks reported no errors. A separate untracked `plans/2026-10/` directory appeared during this review and was not edited.
