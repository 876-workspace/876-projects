# Build intent-based overlays for Console

Phase 2 · Issue CON-149 · Plan `plans/adaptive-console/plan.md` · Decisions D04, D09, D10, D11 · Builds on Phase 1 (stacked branch).

## Objective

One `<Overlay intent>` component that picks popover, dialog, bottom sheet with detents, full-screen sheet or docked panel from the task's intent and the size class, and meets one behaviour contract: back closes it first, focus returns to the trigger, dialogs stay above the software keyboard, closed overlays render nothing. Matches the Claude app references: anchored `⋯` menu growing from its corner, centred rename dialog above the keyboard, usage bottom sheet with grabber, round close on the left, centred title and a grouped action capsule on the right (`reference/screenshots/claude-usage-sheet-detents.png`, `reference-overlay-patterns-a.png`, `reference-overlay-patterns-b.png`). Migrate the Users and Organizations overlays listed below.

## How to work

- Branch `feat/adaptive-console-2-overlays` from `feat/adaptive-console-1-environment` (the previous phase's branch; phases are stacked). PR into `feat/adaptive-console-1-environment`, title `feat(console): intent-based overlays`.
- pnpm only, conventional commits, delete what you replace. Do the whole phase yourself; do not delegate.
- Read first: D04, D11, inventory §4.11; Base UI docs in `node_modules/@base-ui/react` for `Dialog`, `Drawer` (`snapPoints`, `snapPoint`, `onSnapPointChange`), `Popover`, `Menu`.

## Current code

| File | Today |
| --- | --- |
| `design-system/overlays/dialog.tsx` | Base UI Dialog. **On phones it is already a bottom-seated sheet** (`max-md:` bottom, `md:` centred). |
| `design-system/overlays/alert-dialog.tsx` | Base UI AlertDialog; 47 files use it |
| `design-system/overlays/sheet.tsx` | `Sheet` (Dialog; `side="right"` is a bottom sheet below `md`, right panel from `md`) and `BottomSheet*` (Base UI Drawer, grabber, close at top right, `full` prop) |
| `design-system/overlays/dropdown-menu.tsx` | Base UI Menu; popup uses `origin-(--transform-origin)`, `zoom-in-95`, 100 ms |
| `design-system/views/filter-panel.tsx` | phone: full-height `Sheet`; desktop: inline section above the list |
| `design-system/views/save-view-dialog.tsx` | `Dialog` for save and rename of a view |
| `app/(app)/users/[username]/_components/delete-user-dialog.tsx`, `ban-user-dialog.tsx`, `restore-user-dialog.tsx`, `purge-user-dialog.tsx` | `AlertDialog` confirmations |
| `components/shell/mobile-dock.tsx` | More sheet (`BottomSheet`) |
| `components/shell/account-sheet.tsx` | account sheet (`BottomSheet full`) |
| `design-system/layout/floating-actions.tsx` | capsule `⋯` menu (`DropdownMenu`, `MENU_CONTENT` classes, `rounded-[22px]`) |

## Target

### Files

```
design-system/adaptive/overlay/
  types.ts
  presentation.ts            OVERLAY_PRESENTATION table + resolvePresentation(intent, size, override?)
  overlay.tsx                'use client'; <Overlay> and <OverlayTrigger>, <OverlayHeader>, <OverlayBody>, <OverlayFooter>
  use-overlay-history.ts     D11
  use-keyboard-inset.ts      VisualViewport → --console-keyboard-inset
  presentations/
    popover-presentation.tsx      Base UI Popover/Menu
    dialog-presentation.tsx       Base UI Dialog, centred on every size
    sheet-presentation.tsx        Base UI Drawer with snap points
    fullscreen-presentation.tsx   Base UI Dialog, full viewport
    docked-presentation.tsx       in-flow panel (no focus trap); registers with DockHost later (Phase 4), plain right column until then
  *.test.tsx
design-system/theme/adaptive.css   overlay recipes (.ds-overlay-*), tokens only
app/dev/adaptive/_sections/overlays-section.tsx
tests/ui/console/adaptive/overlays.spec.ts
```

### Types

```ts
export type OverlayIntent = 'menu' | 'confirm' | 'quick-edit' | 'form' | 'inspector' | 'picker'
export type OverlayPresentation = 'popover' | 'dialog' | 'sheet' | 'fullscreen' | 'docked'

export const OVERLAY_PRESENTATION: Record<OverlayIntent, Record<SizeClass, OverlayPresentation>> = {
  menu:         { compact: 'popover',    medium: 'popover', expanded: 'popover' },
  confirm:      { compact: 'dialog',     medium: 'dialog',  expanded: 'dialog' },
  'quick-edit': { compact: 'dialog',     medium: 'dialog',  expanded: 'dialog' },
  form:         { compact: 'fullscreen', medium: 'dialog',  expanded: 'dialog' },
  inspector:    { compact: 'sheet',      medium: 'sheet',   expanded: 'docked' },
  picker:       { compact: 'sheet',      medium: 'popover', expanded: 'popover' },
}

export type OverlayHeaderAction = { id: string; label: string; icon: ActionIconKey; onSelect: () => void }

export interface OverlayProps {
  id: string                          // stable, used by history: 'users.filters'
  intent: OverlayIntent
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string                // sr-only unless the presentation shows it
  anchor?: React.RefObject<HTMLElement | null>   // menu, picker
  detents?: readonly number[]         // sheet; default [0.5, 1] for inspector, [1] for picker; fractions of viewport height
  headerActions?: OverlayHeaderAction[]          // grouped capsule at the top right (refresh, info)
  size?: 'sm' | 'md' | 'lg'           // dialog widths from tokens
  presentationOverride?: Partial<Record<SizeClass, OverlayPresentation>>   // needs a code comment saying why
  children: React.ReactNode
}
```

`menu` overlays render `role="menu"` items; give `Overlay` a `<OverlayMenuItem>` and `<OverlayMenuSeparator>` (thin wrappers over the Menu primitives) so the `⋯` menus in Phase 3 use it.

### Header anatomy (sheet and fullscreen)

```
 ───── grabber ─────                         (sheet only, centred, 36×5, 8px from top)
 ( × )        Title (centred)        ( ⟳ │ ⓘ )
```
- Close is a 40px round button at the left (`.ds-overlay-close`), title centred in the row, `headerActions` as one capsule at the right, same recipe as the top-bar capsule (Phase 4 will share it). Fullscreen forms: Cancel text button at the left, title, primary Save at the right (from the form, see below).
- Header row height, gutters, grabber size and radii are tokens (`--console-overlay-*`), not arbitrary values (D09).

### Behaviour contract

| # | Rule | Test |
| --- | --- | --- |
| O1 | Opening pushes a history entry; back (popstate) closes the top overlay; closing in the UI pops its own entry; reload never reopens it; forward does not reopen it | Playwright: open sheet, `page.goBack()`, sheet closed and URL unchanged; open, close with ×, `goBack()` leaves the page normally |
| O2 | Focus moves into the overlay and returns to the trigger on close; Escape closes on desktop | unit + Playwright |
| O3 | `quick-edit` and `form` keep the focused input visible when the keyboard opens: dialogs sit at `bottom: max(24px, var(--console-keyboard-inset))` on compact; `use-keyboard-inset` sets `--console-keyboard-inset` from `visualViewport` (iOS); `interactiveWidget: 'resizes-content'` (Phase 1) covers Chromium | unit for the hook with a mocked `visualViewport` |
| O4 | Page scroll is locked while a modal is open; inner content scrolls with `overscroll-behavior: contain` | Playwright |
| O5 | Sheets snap to `detents`, drag only from the grabber and header, close when dragged below the lowest detent | Playwright drag on phone projects |
| O6 | One overlay deep: opening a second modal overlay closes the first (except `confirm` opened from inside a `form`) | unit |
| O7 | Closed overlays render nothing; presentation modules are loaded with `next/dynamic` only when first opened | unit: no portal node when closed |
| O8 | Async content shows a skeleton of its final shape (component slot `loading`) | gallery |
| O9 | `prefers-reduced-motion`: fade only | Playwright with `reducedMotion: 'reduce'` |
| O10 | Touch rows ≥ 44px; destructive menu items separated and pink | gallery screenshot |

`use-overlay-history.ts`:

```ts
export function useOverlayHistory(id: string, open: boolean, close: () => void) {
  // open: history.pushState({ ...history.state, __overlay: id }, '') once per opening
  // popstate: if the entry we pushed is no longer current → close()
  // close via UI: if history.state?.__overlay === id → history.back()
  // must keep Next's own history.state keys (spread the existing state)
}
```

Prove this works with the App Router first (a gallery section with a sheet and a link inside it): back closes the sheet, a link inside the sheet navigates normally, Next's back/forward between pages still restores scroll. If Next drops the entry, fall back to close-on-popstate with `history.pushState(history.state, '')` and record the deviation in the report.

### Motion tokens (D09)

Add to `tokens.css` / `tokens.json`:

```
--console-motion-fast: 120ms; --console-motion-normal: 180ms; --console-motion-slow: 260ms;
--console-ease-standard: cubic-bezier(0.2, 0, 0, 1); --console-ease-enter: cubic-bezier(0.16, 1, 0.3, 1);
```
Reduced motion sets durations to 0 except opacity; `html[data-perf='lite']` maps slow to normal. Popovers scale and fade from `--transform-origin` (Base UI sets it) over `--console-motion-normal`.

### Effects (D10)

Overlay surfaces use `--console-overlay-surface`; under `html[data-perf='full']` and `@supports (backdrop-filter: blur(1px))` the popover and capsule surfaces become translucent with blur; in lite they are opaque `raised`.

### Migrations in this phase

| Where | Today | After |
| --- | --- | --- |
| `design-system/views/filter-panel.tsx` | `Sheet` on phone, inline section on desktop | `Overlay intent="inspector" id="views.filter"`: sheet with detents `[0.6, 1]` on compact; on expanded keep today's inline section placement by rendering the `docked` presentation as the in-flow section (same markup as today) |
| `design-system/views/save-view-dialog.tsx` | `Dialog` | `Overlay intent="quick-edit"` when renaming, `intent="form"` when creating with sharing options |
| Users `delete-user-dialog.tsx`, `ban-user-dialog.tsx`, `restore-user-dialog.tsx`, `purge-user-dialog.tsx` | `AlertDialog` | `Overlay intent="confirm"` (keep the step-up flow if one is used) |
| `components/shell/mobile-dock.tsx` More sheet | `BottomSheet` | `Overlay intent="inspector" id="shell.more" detents={[1]}` with the header anatomy (× left, "More" centred). Content unchanged here; Phase 4 restructures it (D13) |
| `components/shell/account-sheet.tsx` | `BottomSheet full` | `Overlay intent="inspector" id="shell.account" detents={[1]}` |
| `design-system/layout/floating-actions.tsx` `⋯` menu | `DropdownMenu` with local classes | `Overlay intent="menu"` anchored to the capsule; same look (rounded panel, 44px rows, icons, separator), classes moved to `.ds-overlay-menu` in `adaptive.css` |

Keep `Sheet`, `BottomSheet`, `Dialog`, `AlertDialog` and `DropdownMenu` modules for now (other pages still use them); Phase 8 deletes or narrows them.

### Gallery section `overlays`

Buttons that open every intent with fixture content: menu (6 items with separator before Archive, like the Claude menu), confirm (delete), quick-edit (rename with a prefilled input, Save disabled until changed), form (three fields), inspector (filters with two detents and a refresh/info header capsule), picker (status list). A "link inside sheet" case for the history test.

### Playwright `overlays.spec.ts`

O1, O2, O5 (phone projects), O7 (DOM count of `[data-slot^="overlay"]` before open is 0), O9, plus screenshots of each intent on `console-phone-ios` and `console-chromium` (`toHaveScreenshot`, light theme).
- Every gallery section this phase adds passes `checkAdaptivePage` (Phase 1 helper: axe, no overflow, light and dark) and `expectReducedMotionRespected`; update only the visual baselines this phase is meant to move and list them in the report.

## Constraints

- Base UI only; no vaul, no new animation library.
- No change to Invoice or `packages/ui`.
- Arbitrary values (`rounded-[22px]`, `w-[…]`) are not allowed in `design-system/adaptive/**`; add tokens.

## Out of scope

Page actions and the page header (Phase 3), the top bar and dock (Phase 4), restructuring the More content (Phase 4).

## Verification

| Check | Command |
| --- | --- |
| Unit tests | `pnpm --filter @876/console-app exec vitest run src/design-system/adaptive/overlay src/design-system/views src/components/shell src/design-system/layout "src/app/(app)/users/[username]/_components" --maxWorkers=1` |
| Type check | `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit` |
| Lint | `pnpm --filter @876/console-app exec eslint <changed files>` |
| Playwright | `pnpm exec playwright test tests/ui/console/adaptive --project=console-phone-android --project=console-phone-ios --project=console-chromium --project=console-webkit --trace off` |

## Deliverables

PR into `feat/adaptive-console`; `plans/adaptive-console/reports/02-overlays.md` with the history-mechanism result stated plainly and screenshots of each intent at 390×844 and 1440×900 in `reports/screenshots/02-*.png`.
