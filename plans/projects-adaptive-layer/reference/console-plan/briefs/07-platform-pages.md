# Move Console platform pages to the adaptive layer

Phase 7 · Issue CON-154 · Plan `plans/adaptive-console/plan.md` · Decisions D05, D06, D08, D12 · Builds on Phase 6.

## Objective

Every platform page outside apps, organization records and workspaces uses the adaptive layer: `PageChrome` with its survey configuration, `PageHeader` with `PageAction` descriptors, `ResourceList` for lists, `RecordDetail` for records, and `Overlay` for menus and dialogs. After this phase none of these pages imports `ResourceToolbar`, `FloatingActions`, `FloatingPrimaryAction` or `DropdownAction`. This is the per-page playbook from `plan.md` applied to about 25 pages; it is mechanical once Phases 3–6 exist, but each page has its own actions and edge cases.

## How to work

- Branch `feat/adaptive-console-7-platform-pages` from `feat/adaptive-console-6-record-pages` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-6-record-pages`, title `refactor(console): platform pages on the adaptive layer`.
- Do the whole phase yourself; do not delegate. Commit per group below (`refactor(console): sessions and security pages on the adaptive layer`, …).
- If the budget for the day runs out, stop at a group boundary, commit, push, and write the report with the groups done and the groups left. The next session continues from the report.
- Read first: `plan.md` (per-page playbook), Briefs 03–06, `research/phone-top-bar-survey.md` (which configuration each route uses).

## Pages

Paths are under `apps/console/src/app/(app)/` unless they start with `src/`.

| Group | Files today | Becomes |
| --- | --- | --- |
| Sessions and security | `sessions/page.tsx`; `security/sign-ins/page.tsx`, `security/sign-ins/loading.tsx`; `security/devices/_components/devices-page-shell.tsx` | `ResourceList` (sessions, sign-ins, devices) with descriptor actions (revoke → `confirm` overlay, refresh command) |
| Requests | `requests/(list)/page.tsx`; `(operator-requests)/requests/all/page.tsx`; `requests/customers/layout.tsx` | `ResourceList`; request records use `RecordDetail` if they have a record layout (check `requests/[id]`), else `PageChrome config` from the survey |
| Audit log | `audit-log/loading.tsx`, `audit-log` view (`useConsoleViewList`) | `ResourceList` with phone rows (actor, action, target, time); no primary action |
| Billing and communications | `billing/operations/page.tsx`; `communications/calls-sms/page.tsx` | `PageHeader` + `ResourceList` where they list records |
| Widgets | `widgets/_components/widgets-toolbar.tsx`; `widgets/new/page.tsx` | list with `widgets.add` primary; the new page uses `PageChrome config="form"` |
| Features and API credentials | `features/page.tsx`; `src/features/api-credentials/components/api-credentials-list-data.tsx` | `ResourceList`; credential create and revoke as overlay descriptors |
| Settings | `settings/orgs/provisioning/_components/provisioning-shell.tsx`; `settings/security/usernames/_components/usernames-manager.tsx`; `settings/users/roles/_components/roles-shell.tsx`; `settings/users/(team)/_components/team-toolbar.tsx` | `PageChrome config="pushed-page"` or `"pushed-list"` per the survey table; managers use `PageHeader` actions; inline tables become `ResourceList` only when they page |
| Root pages | `dashboard`, `reports`, `statistics`, `storage`, `services`, `design` (read each; they may have no toolbar) | `PageChrome` configuration only; no layout changes beyond the shell tokens |

Before starting, regenerate the list so nothing is missed:

```sh
cd apps/console/src
rg -l "ResourceToolbar|FloatingActions|FloatingPrimaryAction|DropdownAction|useIsMobile" --glob '!*.test.*' \
  | rg -v "^app/\(app\)/(apps/\[slug\]|orgs/\[slug\]|workspace/)|^features/(crm|billing/records|orgs)/"
```

Everything this prints (other than `design-system/` owners, which Phase 8 deletes) belongs to this phase.

## Survey findings this phase resolves

From `research/phone-top-bar-survey.md` §3 (item numbers are the survey's):

| Item | Page | Required change |
| --- | --- | --- |
| 1 | `/widgets`, `/storage` and children | back to `/services`; remove the in-page text link to `/storage` on policies and quotas |
| 2 | `/billing/operations` | back to `/billing`; "Reconcile" is a command, not an add: icon `reconcile`, label kept as the accessible name (item 16) |
| 3 | `/widgets/new` | `form` configuration with back to `/widgets`; drop the list toolbar and its refresh |
| 4, 26 | `/requests/{customers,teams,categories,forms,priorities,all}`, audit log, reports viewer, sign-ins, API credentials, statistics, sessions | `pushed-list` / `pushed-page` with back to their parent (`/requests` for the requests pages) |
| 5 | manage-views pages (`/users/views`, `/audit-log/views`, …) | `pushed-page` with back to the list; remove the text arrow on compact |
| 7, 14 | request records and request edit | `record`: status selector stays in the hero as the record's status control; Assign and Edit become actions (Edit primary, Assign overflow); edit goes back to the request |
| 15 | `/sessions/[id]` | Revoke becomes a destructive overflow action with a `confirm` overlay |
| 20, 21 | `/users/new`, `/security/api-credentials/new` and edit, `/features/new`, `/settings/users/new`, `/settings/users/roles/new` | `form` with back; check each form has a Cancel; add one if missing |
| 22 | pages with a raw `<h1>` | use `PageTitle` (or `PageHeader`) so the collapse and title capsule read the right heading |

`/users/new` and `/features/new` sit under Users and Features but are forms; they belong here.

## Playbook per page

1. Declare `PageChrome config=…` (survey configuration, title, subtitle, back target).
2. Turn toolbar props into a `PageAction[]` builder in the route's `_lib/` (pure, unit-tested): `primaryIconOnly`/`mobilePrimary` → `placement: 'primary'`; `dropdownActions` → `overflow` with an `icon` and a `group`; `refresh` → `{ kind: 'command', command: '<resource>.refresh' }` plus `useActionCommands`; disabled buttons get a `disabledReason`.
3. Lists: wrap in `ResourceList`; write the phone row definition (`*-phone-row.ts`, `'use client'`) using the rules in Brief 05 (one leading visual, two lines, status only when not normal); keep columns for desktop.
4. Menus and dialogs: `Overlay` with the intent table (D04). Delete local `open` state where an overlay id replaces it.
5. Replace any `useIsMobile` with `useSizeClass` or CSS container queries.
6. Empty, no-results, error, access and offline states through `design-system/adaptive/states` (Phase 5); delete page-local empty markup.
7. Forms: `FormActions` and `useUnsavedChanges` (Phase 6); 16px inputs, `inputMode`, `autoComplete`, `enterKeyHint`.
8. Accessibility: the page's `<h1>` is unique, icon-only buttons have names, `checkAdaptivePage` passes.
9. Delete what the page no longer imports. Keep `loading.tsx` skeletons matching the new layout (compact skeleton on compact).
10. Run the page's tests; add a builder test. Update only this page's visual baselines and list them.

## Gallery and Playwright

No new gallery sections. Extend `tests/ui/console/adaptive/pages.spec.ts` with one smoke per group at 390 and 1440: page renders, top bar configuration matches the survey (back button presence, title capsule), primary action reachable, no horizontal overflow at 320. Signed-in pages use the D14 fixture and are skipped without a saved session; say in the report which ran. Run `checkAdaptivePage` on each.

## Constraints

- Behaviour stays the same: same data, permissions, server actions, query parameters and saved views.
- No design changes beyond what the layer gives (tokens, configurations, rows). Visual refinement is the owner's later overhaul.
- `src/features/crm/*` and `src/features/billing/records/*` belong to Phase 8 even though they are not under `app/`.

## Out of scope

Apps, organization records' sub-pages, workspaces, CRM and billing records (Phase 8); deleting the old modules (Phase 8).

## Verification

| Check | Command |
| --- | --- |
| Unit tests for touched routes | `pnpm --filter @876/console-app exec vitest run <touched folders> --maxWorkers=1` (list them in the report) |
| Type check | `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` |
| Leftovers | the `rg` command above prints only `design-system/` files and Phase 8 paths |
| Playwright | `pnpm exec playwright test tests/ui/console/adaptive --project=console-phone-android --project=console-chromium --trace off` |

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/07-platform-pages.md` with a table of every page (group, configuration, list or not, tests run), the `rg` output, and screenshots at 390×844 of one page per group.
