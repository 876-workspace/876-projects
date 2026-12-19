# Build adaptive record pages in Console

Phase 6 · Issues CON-153, CON-159 · Plan `plans/adaptive-console/plan.md` · Decisions D05, D06, D08, D09 · Builds on Phase 5. The owner reviews the result before Phase 7 starts.

## Objective

A `RecordDetail` compound gives every record the same anatomy: a header (identity, status, meta), quick actions, tabs and content. On phones the header becomes a hero under the `record` top bar, the record's actions move into the top bar's `⋯` capsule as grouped, icon-led descriptors, and the tabs stick under the top bar. The "1 of 3 in Active users · Next" position line is removed (CON-159). Users and Organizations move to it.

## How to work

- Branch `feat/adaptive-console-6-record-pages` from `feat/adaptive-console-5-resource-lists` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-5-resource-lists`, title `feat(console): adaptive record pages`.
- Do the whole phase yourself; do not delegate. pnpm only, conventional commits, delete what you replace.
- Read first: D05, D08, Brief 03 (action descriptors and the `⋯` menu look), Brief 04 (`PageChrome`, `TOP_BAR_CONFIGS.record`), the survey `research/phone-top-bar-survey.md`, and screenshots `console-user-record-phone-today.png`, `console-user-record-menu-today.png`, `claude-overflow-menu-grouped.png`, `reference-record-detail.png`.

## Current code

| File | Today |
| --- | --- |
| `app/(app)/users/[username]/layout.tsx` (256 lines) | server layout: `RecordCollectionScope basePath="/users"`, `DetailChromeGate` (swaps in an edit header under `/edit`), `UserRecordHeader` (PageBack, `RecordNavigator`, `PageHeader` with `UserActions`, avatar in `ChangeImageDialog`, `PageTitle` with a status `Badge`, `UserCountryFlag` before the name, a meta line: @username, company with `OrgAvatar`, joined date), `UserNavigation` (`RouteTabs`), `DeletedNotice` |
| `users/[username]/_components/user-actions.tsx` | client: `FloatingActions` with Edit primary and a `phoneMenu: DropdownAction[]` (Ban has no icon), plus a desktop `DropdownMenu` with the same items; opens Ban, Delete, Purge, Restore dialogs held in `useState` |
| `users/[username]/_components/user-record-navigation.tsx` | `RouteTabs tabs={userRouteTabs(base, permissions)}`: Overview, Activity, Organizations, Security, … |
| `app/(app)/orgs/[slug]/layout.tsx` (187 lines) | same shape; `OrgActions` at line 160, `RecordNavigator` at line 162 (after the header) |
| `orgs/[slug]/_components/org-actions.tsx` | client actions with Delete, Purge, Restore dialogs; has `org-actions.test.tsx` |
| `design-system/views/record-navigator.tsx` | renders "n of N in <view> · Previous · Next" from the record collection |
| `components/patterns/detail/*` | `detail-chrome-gate`, `detail-hero`, `detail-header-skeleton`, `info-section`, `stat-tile`, `detail-views`, … |
| `design-system/data/route-tabs.tsx` | scrolling pill tabs |

Defects in the screenshots to fix: the position line pushes the title down and collides with the open menu; the globe/flag glyph before the name; the name is clipped by the menu; the status pill wraps under the name at a different left edge; the meta line starts outside the gutter (`rick-s-smartphones` is cut at the left); the tab strip has no sticky behaviour; Ban has no icon; Delete and Purge are not visually grouped like the reference.

## Target

### Files

```
design-system/adaptive/record-detail/
  record-detail.tsx     Root, Header, QuickActions, Tabs, Content (server-compatible)
  record-hero.tsx       compact hero: avatar 64px, name (2 lines max), status pill when not normal, meta row
  record-tabs.tsx       'use client'; RouteTabs wrapper, sticky under the top bar on compact
  quick-actions.tsx     round 56px buttons with a caption under each, max 4 (compact only)
app/(app)/users/[username]/_lib/user-actions.ts     user record PageAction[] builder (pure)
app/(app)/orgs/[slug]/_lib/org-actions.ts           org record PageAction[] builder (pure)
app/dev/adaptive/_sections/records-section.tsx
tests/ui/console/adaptive/records.spec.ts
```

Delete: `design-system/views/record-navigator.tsx` and its tests, and every import of it (users and orgs layouts). Keep `RecordCollectionScope` and `RecordCollectionLink`: they carry the view context used for back navigation and list restore.

### Composition

```tsx
<RecordDetail.Root>
  <PageChrome config="record" title={displayName} subtitle={orgName} back={{ href: '/users', label: 'Users' }} />
  <RecordDetail.Header
    media={<UserAvatar … />}             {/* ChangeImageDialog stays around it */}
    title={displayName}
    status={user.banned ? { label: 'Banned', tone: 'negative' } : statusOf(user)}   {/* omitted when normal: DESIGN rule 8 */}
    meta={[ username && `@${username}`, company && <OrgChip … />, `Joined ${formatDate(created_at)}` ]}
    actions={userRecordActions(user, { canDeleteUsers })}
  />
  <RecordDetail.QuickActions actions={quick} />   {/* compact only; desktop already shows primary/secondary in the header */}
  <RecordDetail.Tabs tabs={userRouteTabs(base, permissions)} />
  <RecordDetail.Content>{children}</RecordDetail.Content>
</RecordDetail.Root>
```

`DetailChromeGate` stays: under `/edit` it swaps the header for the form configuration (`PageChrome config="form"`).

### Layout by size

| Part | expanded / medium | compact |
| --- | --- | --- |
| Top bar | none (desktop header) | `record`: back capsule, title capsule appears only after the hero scrolls away (name over org), actions capsule with `⋯` and the primary (Edit) |
| Header | today's desktop header without the position line and without the flag | hero: avatar left 64px, name and status to its right on one baseline group; meta row below, aligned to the page gutter, wraps, never clips |
| Actions | primary button and `⋯` menu in the header | `⋯` in the top-bar actions capsule (Brief 03 menu look); Edit is the primary icon |
| Quick actions | none | up to 4 round buttons under the hero for common non-destructive commands (users: Email, Sessions, Organizations; orgs: Members, Billing, Open workspace); destructive actions are never quick actions |
| Tabs | `RouteTabs` below header | the same tabs, `position: sticky; top: var(--console-phone-bar-bottom)`, background matches page, hairline when stuck |
| Deleted notice | above content | same, full width in the gutter |

### Record actions as descriptors

```ts
// users/[username]/_lib/user-actions.ts
export function userRecordActions(user: UserSummary, opts: { canDeleteUsers: boolean }): PageAction[] {
  const deleted = user.deleted_at !== null
  return [
    { id: 'user.edit', kind: 'link', href: `/users/${user.username ?? user.id}/edit`, label: 'Edit', icon: 'edit', placement: 'primary' },
    { id: 'user.ban', kind: 'overlay', overlay: 'user.ban', label: user.banned ? 'Unban' : 'Ban', icon: 'ban', placement: 'overflow', group: 'access' },
    ...(deleted ? [{ id: 'user.restore', kind: 'overlay', overlay: 'user.restore', label: 'Restore', icon: 'restore', placement: 'overflow', group: 'access' } as const] : []),
    ...(opts.canDeleteUsers && !deleted ? [{ id: 'user.delete', kind: 'overlay', overlay: 'user.delete', label: 'Delete', icon: 'delete', tone: 'destructive', placement: 'overflow', group: 'danger' } as const] : []),
    ...(opts.canDeleteUsers ? [{ id: 'user.purge', kind: 'overlay', overlay: 'user.purge', label: 'Purge', icon: 'purge', tone: 'destructive', placement: 'overflow', group: 'danger' } as const] : []),
  ]
}
```

Add `ban` and `purge` to `ACTION_ICONS` (Brief 03) if missing; Purge must not reuse the Delete icon. The Ban, Restore, Delete and Purge dialogs become `Overlay` ids (`intent="confirm"`, Phase 2), mounted once in the record's client island and opened by id; delete the `useState` flags and `UserActions`'/`OrgActions`' duplicated phone and desktop menus. Organizations do the same with their actions. Keep permission checks where they are now (server props), and keep the server actions' own authorization untouched.

### Survey findings for users and organizations

From `research/phone-top-bar-survey.md` §3:

- Item 9: pages under `/orgs/[slug]` that render their own `PageBack` or `ResourceToolbar` (billing accounts, payment intents and methods, subscriptions, customers, support, billing forms) stack a second back and a second capsule on the org header's. In this phase make the org layout's `RecordDetail` yield: a nested page that declares `PageChrome` (back to the org tab it came from) and actions wins; the org's own actions then move out of the top bar for that page. Phase 8 migrates those sub-pages; until then, the old `PageBack` there renders nothing on compact (Phase 4), so only the org's back shows.
- Item 10: `/users/[username]/addresses/new` keeps the record's Edit/⋯ and header. Extend `DetailChromeGate` to treat any `/new` and `/edit` route under the record as a form (`PageChrome config="form"`, back to the address list).
- Item 6: `/users/[username]/addresses/[addressId]/edit` loses all back; the form configuration above gives it one.
- Items 23, 24: org tab pages with their own `<h1>` (members, storage, email, modules, billing overview) become section headings (`<h2>`), so the hero's name is the page's one `<h1>`. The status stays in the hero (not the status slot), so it is not shown twice.

### Forms on phones

Record edit pages (`/users/[username]/edit`, `/orgs/[slug]/edit`, address forms) are the first forms on the new shell; Phases 7–8 apply the same pieces to every other form.

- `design-system/adaptive/form/form-actions.tsx`: Save and Cancel. On medium/expanded they stay where forms put them today. On compact they sit in a bar fixed to the bottom of the visual viewport (`position: fixed; bottom: 0` plus `env(safe-area-inset-bottom)`, and `interactive-widget=resizes-content` from Phase 1 so the bar rides above the keyboard; fall back to `visualViewport` resize offsets where the viewport meta is ignored). The dock hides while a form has focus. Save is the primary button and shows progress; Cancel goes back.
- `design-system/adaptive/form/use-unsaved-changes.ts`: when the form is dirty, mark `data-dirty="true"` on the form (Phase 9 reads it), confirm before leaving through the top-bar back, Cancel, the dock or the browser back (D11's history entry), with `Overlay intent="confirm"`: "Discard changes?" Discard / Keep editing. `beforeunload` only while dirty.
- Inputs: 16px minimum on compact (token), correct `inputMode`, `autoComplete` and `enterKeyHint` on the record forms touched here; the field with an error scrolls into view above the bar and receives focus after a failed save.
- The form configuration's top bar shows back (as Cancel) and the title; no actions capsule.

Playwright: on the phone projects, open the gallery form fixture, focus the last field, check the Save bar is visible above the keyboard area (compare to `visualViewport.height`), make an edit, press back, see "Discard changes?".

### Position line removal (CON-159)

Remove the "n of N in <view> · Next" line from both record layouts and delete `record-navigator.tsx`. The owner chose removal; no replacement control. Record navigation remains back to the list (with restore from Phase 5).

### Gallery section `records`

A fixture user and organization rendered with `RecordDetail` at 320, 390, 768 and 1440 widths: long names (40 characters), no avatar, banned, deleted, a viewer without delete permission, the menu open on compact.

### Playwright `records.spec.ts`

- Compact: no element with text matching `/\d+ of \d+ in /`; hero name, status and meta lie within the page gutter (bounding boxes ≥ `--console-page-pad-x`); no horizontal overflow at 320.
- Compact: tabs stick under the top bar after scrolling 600px.
- Compact: the `⋯` menu opens anchored to the actions capsule; every row has an icon; Delete and Purge are in the last group; Escape and browser back close it (D11).
- Compact: the title capsule shows the name only after the hero scrolls out.
- Desktop: header, actions and tabs match today's layout without the position line.
- Viewer without the danger permission sees no Delete or Purge.
- `checkAdaptivePage` (axe, light and dark, 200% text) on the records gallery section and, with a D14 session, on `/users/[username]` and `/orgs/[slug]`.
- Update only the visual baselines for user and organization records and list them in the report.

## Constraints

- Server components stay server components; only the actions island, tabs and quick actions are client.
- Do not change data loading (`resolveUser`, `resolveViewerAccess`, request-cached), tabs' permission gating, or dialog behaviour.
- Tokens only; no new hard-coded sizes in components.

## Out of scope

Other record pages (apps, workspace, billing records: Phase 8), editing forms' layouts beyond the `form` configuration, Invoice (INV-549).

## Verification

| Check | Command |
| --- | --- |
| Unit tests | `pnpm --filter @876/console-app exec vitest run src/design-system/adaptive "src/app/(app)/users/[username]" "src/app/(app)/orgs/[slug]" src/components/patterns/detail --maxWorkers=1` |
| Type check | `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` |
| No leftovers | `rg -n "RecordNavigator|record-navigator" apps/console/src` returns nothing |
| Playwright | `pnpm exec playwright test tests/ui/console/adaptive/records.spec.ts --project=console-phone-android --project=console-phone-ios --project=console-chromium --trace off` |

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/06-record-pages.md` with before and after screenshots of the user and organization records at 390×844 (menu closed and open) and 1440×900.
