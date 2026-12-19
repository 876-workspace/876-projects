# Move app, organization and workspace pages to the adaptive layer and delete the old layer

Phase 8 · Issue CON-155 · Plan `plans/adaptive-console/plan.md` · Decisions D01, D05, D06, D08 · Builds on Phase 7.

## Objective

The remaining Console pages (application sections, organization record sub-pages, organization workspaces, CRM and billing records) use the adaptive layer. Then the old layer is deleted and lint rules stop it coming back. After this phase no Console code mounts a paired phone and desktop tree, imports `useIsMobile`, or positions phone chrome itself.

## How to work

- Branch `feat/adaptive-console-8-app-org-workspace` from `feat/adaptive-console-7-platform-pages` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-7-platform-pages`, title `refactor(console): app, organization and workspace pages on the adaptive layer`.
- Do the whole phase yourself; do not delegate. Commit per group. Do the deletion group last.
- If the day's budget runs out, stop at a group boundary, commit, push, and write the report with what is done and what is left.
- Read first: Brief 07's playbook (same steps), the survey `research/phone-top-bar-survey.md` §3 items 9, 11, 12, 13, 17, 18, 19.

## Pages

Paths under `apps/console/src/app/(app)/` unless they start with `src/`.

| Group | Files today | Becomes |
| --- | --- | --- |
| Application record | `apps/[slug]/layout.tsx`, `apps/[slug]/_components/app-section-header.tsx` | `RecordDetail` for the app; `AppSectionHeader` replaced; every section's back goes to the app, not `/apps` (item 12); sections without a header (`permissions`, `roles`, `widgets`, `modules`, item 13) get `PageChrome` |
| Application lists | `apps/[slug]/customers/page.tsx`, `invoices/page.tsx`, `payments/page.tsx` (two titles and two capsules today, item 17); `features/_components/features-toolbar.tsx`; `plans/_components/plans-toolbar.tsx`; `subscribers/_components/subscribers-toolbar.tsx`; `provisioning/_components/app-provisioning-shell.tsx`; `api-keys` | one `PageHeader` per page; `ResourceList` for `features`, `plans` (`plans-view-list`), `subscribers` (`subscribers-view-list`, `plan-subscribers-view`) and their `@list` slots |
| Plan pricing | `apps/[slug]/plans/[planSlug]/pricing/(list)/page.tsx` (capsule inside a card, item 18), `pricing/new`, `pricing/[priceId]/edit` (two backs, item 11) | pricing is a section of the plan record; forms use `form` with back to the pricing list |
| Organization sub-pages | `orgs/[slug]/billing/payment-intents/page.tsx`, `billing/payment-methods/_components/payment-methods-manager.tsx`, `billing/subscriptions/(list)/page.tsx` and `loading.tsx`, `customers/(list)/page.tsx` and `loading.tsx`, `support/(list)/page.tsx`, billing accounts and their edit pages | `PageChrome` back to the org tab; actions through `PageHeader`; lists through `ResourceList`; removes the stacked backs and capsules (item 9) |
| Workspaces | `workspace/[orgSlug]/_components/finance-workspace-overview.tsx`, `finance-workspace-pages.tsx`; `billing/subscriptions/page.tsx`, `billing/subscriptions/[subscriptionId]/page.tsx` (list toolbar on a record, item 19); `crm/requests/(list)/page.tsx`; `projects/{page,delivery,issues,projects}`; `time/{page,entries,projects}`; `work/{page,events,tasks}` | `pushed-list` / `pushed-page` / `record` per the survey; overviews drop the lone-`⋯` refresh capsule (refresh moves into the page's Display sheet or pull of the list) |
| CRM | `src/features/crm/components/customers-toolbar.tsx` (uses `useIsMobile`), `categories-manager.tsx`, `priorities-manager.tsx`, `teams-manager.tsx`, `request-header-actions.tsx`, `request-record-shell.tsx`, `request-back-link.tsx` | descriptors and `ResourceList`; request record per Brief 07's item 14 rule (shared with Phase 7's request pages; do not duplicate) |
| Billing records | `src/features/billing/records/workspace-quotes-page.tsx`, `workspace-refunds-page.tsx`, `workspace-sales-receipts-page.tsx` | `ResourceList` |
| Organization cards | `src/features/orgs/components/list-card.tsx` | uses the adaptive row or card from Phase 5 |

Regenerate before starting:

```sh
cd apps/console/src
rg -l "ResourceToolbar|FloatingActions|FloatingPrimaryAction|DropdownAction|useIsMobile|PhoneTitleBar|max-md:hidden|md:hidden" --glob '!*.test.*'
```

## Deletion group (last)

Delete, with their tests and CSS:

| Delete | Replaced by |
| --- | --- |
| `design-system/data/resource-toolbar.tsx` | `PageHeader` + descriptors |
| `design-system/layout/floating-actions.tsx` (`FloatingActions`, `FloatingPrimaryAction`, `DropdownAction`) | top-bar actions capsule |
| `design-system/layout/phone-title-bar.tsx` | `PhoneTopBar` title capsule |
| `PageBack` phone rendering and `.ds-back`, `.ds-titlebar`, `.ds-capsule*`, the `body:has(...)` padding rule in `theme/phone.css`, the `phone-screens.css:117` override | `PhoneTopBar` |
| `phoneBackTarget()` in `components/shell/mobile-dock.tsx` | `resolveTopBar` |
| the `mobile` column meta and any `legacyPhoneRows` left by Phase 5 | phone row definitions |
| `design-system/README.md` sections that document the deleted pieces | the adaptive layer guide (Phase 10) |

`useIsMobile` stays in `packages/ui` (Invoice uses it); Console stops importing it.

### Lint rules

Add to `apps/console/eslint.config.mjs`:

```js
{
  files: ['src/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': ['error', {
      paths: [
        { name: '@876/ui/hooks/use-mobile', message: 'Use useSizeClass() or a container query (plan D03).' },
      ],
      patterns: [
        { group: ['**/resource-toolbar', '**/floating-actions', '**/phone-title-bar'], message: 'Removed by the adaptive layer; use PageHeader and PageChrome.' },
      ],
    }],
    'no-restricted-syntax': ['error', {
      selector: "JSXAttribute[name.name='className'] Literal[value=/(^|\\s)(max-md|md):hidden(\\s|$)/]",
      message: 'Do not mount paired phone and desktop trees. Branch with useSizeClass() inside an adaptive component (plan D06).',
    }],
  },
},
```

Check the real import path of `useIsMobile` before writing the rule. Allow `md:hidden` only inside `design-system/adaptive/**` with an override block, and list any other legitimate uses in the report (for example a purely decorative element); do not add blanket disables.

## Verification

| Check | Command |
| --- | --- |
| Unit tests for touched routes | `pnpm --filter @876/console-app exec vitest run <touched folders> --maxWorkers=1` |
| Type check | `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` |
| Lint | `pnpm --filter @876/console-app lint` |
| Leftovers | the `rg` above returns only `design-system/adaptive/**` |
| Playwright | `pnpm exec playwright test tests/ui/console --project=console-phone-android --project=console-phone-ios --project=console-chromium --trace off` (the whole Console UI suite, once, at the end) |
| Visual set | `pnpm exec playwright test tests/ui/console/visual --project=console-chromium --trace off`; every changed snapshot since Phase 1 is listed in some phase report |
| Build | `cd apps/console && NEXT_SKIP_BUILD_TYPECHECK=1 pnpm build` (check `df -h /` first; needs about 3 GB free) |

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/08-app-org-workspace-pages.md` with the page table, a before and after sheet built from the Phase 1 and current visual snapshots for the ten signed-in pages (or the gallery when no D14 session was available), the leftover `rg` output, lint and Playwright results, and screenshots of an app section, an org sub-page and a workspace list at 390×844.
