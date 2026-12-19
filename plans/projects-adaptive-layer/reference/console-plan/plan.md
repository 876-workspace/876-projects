---
title: Adaptive component layer for Console
---
Issue: CON-147 (plan). Phases: CON-148 to CON-156, CON-157. Related: CON-158 (screen survey), CON-159 (record position line), CON-135 (delivered by Phase 5), PROJ-869, INV-548, INV-549.
Goal: Adaptive Console interface for phones and desktop (`ms_01a277604df17705be0d7ff0e0dddbe8`).
Branch: `feat/adaptive-console` (integration branch). Phase branches `feat/adaptive-console-<n>-<slug>`, each a PR into `feat/adaptive-console`.

## Summary

Console has phone support, but it is spread through pages: `useIsMobile` branches that are wrong on the server, a table and phone rows mounted together, a props-bag `ResourceToolbar` with presentation flags, and three separately positioned top-row pieces (back button, actions capsule, collapsed title) that leave a lone `+` floating over an empty band. That makes every visual change a page-by-page job.

This plan builds one adaptive layer inside Console's design system so components decide how they look on a phone or desktop and pages only declare what they have. The owner's purpose (2026-12-15) is to make the coming overhaul of Console's look easy: structure and behaviour live in components, every visual value lives in tokens, and the overhaul then edits tokens and recipes in one place. The phone experience follows the Claude mobile app: one top bar of back button, title capsule and actions capsule with a status slot; anchored menus; focused dialogs above the keyboard; bottom sheets with detents. It is built for low-cost Android phones used in a browser first and as an installed PWA second.

Console is the experiment. Invoice keeps its look and code; INV-548 decides adoption afterwards. 876 Projects shares most of Console's design system, so the layer is brand-neutral and copyable as source (PROJ-869 is the first candidate).

Read before anything else:
- `reference/console-code-inventory.md`: the current code with excerpts, types, file paths and the checks of the owner's draft against the code.
- `reference/owner-adaptive-ui-draft.md`: the owner's draft (written without repository access; §5 of the inventory lists where it is wrong).
- `reference/screenshots/`: today's Console on a phone, the Claude app targets, and references.
- `research/phone-top-bar-survey.md`: every Console route classified by the top-bar slots it needs (CON-158).

## Decisions

| File | Decision | Status |
| --- | --- | --- |
| [D01](decisions/D01-adaptive-layer-lives-in-console.md) | The layer lives in `apps/console/src/design-system/adaptive/`, brand-neutral | Agreed (owner: Console first, 2026-12-15) |
| [D02](decisions/D02-no-mobile-ui-framework.md) | No Ionic, Framework7, Konsta UI or Capacitor | Recommended default |
| [D03](decisions/D03-size-classes-and-server-hint.md) | Size classes, data attributes and a server hint replace `useIsMobile` | Recommended default |
| [D04](decisions/D04-intent-based-overlays.md) | Overlays declare intent; one table picks the presentation | Recommended default |
| [D05](decisions/D05-actions-are-descriptors.md) | Page actions are serializable descriptors with a command registry | Recommended default |
| [D06](decisions/D06-compound-components-first.md) | Compound components before configuration objects | Recommended default |
| [D07](decisions/D07-document-scroll-on-phones.md) | Phones scroll the document | Recommended default |
| [D08](decisions/D08-one-phone-top-bar.md) | One phone top bar with fixed slots and named configurations | Agreed (owner, 2026-12-15: "how this design is to actually look") |
| [D09](decisions/D09-structure-separate-from-look.md) | Structure separate from look; all visual values are tokens | Agreed (owner, 2026-12-15) |
| [D10](decisions/D10-lite-performance-tier.md) | Lite performance tier without blur | Recommended default |
| [D11](decisions/D11-back-closes-overlays.md) | Back closes the top overlay first | Recommended default |
| [D12](decisions/D12-phone-lists-load-on-scroll.md) | Phone lists mount one body and load on scroll | Recommended default |
| [D13](decisions/D13-more-navigation-presentation.md) | OPEN: More as bottom sheet or side drawer | Open; default: bottom sheet with drawer-style content, both built in the gallery |
| [D14](decisions/D14-signed-in-page-tests.md) | Signed-in pages are tested with a saved session from a test operator | Accepted; no auth bypass, specs skip without the session |

## Phases

| Phase | Name | Issue | Brief | Depends on |
| --- | --- | --- | --- | --- |
| Phase 1 | Screen size, input and performance detection | CON-148 | [01-environment-and-gallery.md](briefs/01-environment-and-gallery.md) | — |
| Phase 2 | Intent-based overlays | CON-149 | [02-overlays.md](briefs/02-overlays.md) | 1 |
| Phase 3 | Action descriptors and the page header | CON-150 | [03-actions-and-page-header.md](briefs/03-actions-and-page-header.md) | 2 |
| Phase 4 | Phone shell with one top bar and page scroll | CON-151 | [04-phone-shell.md](briefs/04-phone-shell.md) | 3 |
| Phase 5 | Adaptive resource lists | CON-152 | [05-resource-lists.md](briefs/05-resource-lists.md) | 4 |
| Phase 6 | Adaptive record pages | CON-153 | [06-record-pages.md](briefs/06-record-pages.md) | 5 |
| Phase 7 | Platform pages on the adaptive layer | CON-154 | [07-platform-pages.md](briefs/07-platform-pages.md) | 6 |
| Phase 8 | App, organization and workspace pages; deletions and lint | CON-155 | [08-app-org-workspace-pages.md](briefs/08-app-org-workspace-pages.md) | 7 |
| Phase 9 | PWA install, update prompt and field performance data | CON-156 | [09-pwa-and-performance.md](briefs/09-pwa-and-performance.md) | 8 (stacked last) |
| Phase 10 | Console adaptive layer guide | CON-157 | [10-documentation.md](briefs/10-documentation.md) | 8, 9 merged to `main` |

Phases run in order because each builds on the previous layer and most touch the shell or shared design-system files. Phase 9 touches disjoint files (manifest, service worker registration, settings Appearance, a new beacon route) and may run in a second session after Phase 4.

## Architecture

```
L6  Route pages          app/(app)/**             server components: data, permissions, actions[]
L5  Page compositions    adaptive/page-header, adaptive/resource-list, adaptive/record-detail
L4  Shell                adaptive/shell: PhoneTopBar, PhoneDock, MoreNavigation, DockHost
L3  Adaptive patterns    adaptive/overlay, adaptive/actions
L2  Primitives           design-system/overlays, primitives, forms (Base UI)
L1  Foundations          theme/tokens.css (+ tokens.json), adaptive/environment, theme/adaptive.css
```

- Imports flow downward only; `design-system/**` never imports `app/`, `features/`, `lib/` (D01). Enforced by lint in Phase 8.
- Three ways to adapt (D03): **A** CSS only (`compact:` variants, container queries) for spacing, size, labels; **B** structural, `useSizeClass()` seeded by the server hint, mount exactly one subtree; **C** lazy client-only for anything shown after a tap (overlays).
- Wrap something in an adaptive component only if it differs by environment, appears on three or more pages, owns focus or accessibility, or is the skeleton/empty/error state of a wrapped pattern.

```
adaptive/
  environment/   types.ts, environment-provider.tsx, use-size-class.ts, environment-script.tsx, resolve-initial-environment.ts (server)
  overlay/       overlay.tsx, presentation.ts, use-overlay-history.ts, bottom-sheet.tsx, docked-panel.tsx
  actions/       types.ts, action-commands.tsx, action-icon.tsx, place-actions.ts
  page-header/   page-header.tsx (Root, Title, Actions, Controls)
  shell/         phone-top-bar.tsx, top-bar-config.ts, phone-dock.tsx, more-navigation.tsx, dock-host.tsx
  resource-list/ resource-list.tsx (Root, Header, Controls, Body, Footer), use-list-restore.ts
  record-detail/ record-detail.tsx (Root, Header, QuickActions, Tabs, Content)
theme/adaptive.css   recipes for all of the above, tokens only
app/dev/adaptive/    development-only gallery (no login) with fixture data
```

## Delivery method

- Implementation runs in Claude Code in the cloud (Duet), one session per phase, from the Brief on the integration branch. Prompt in `runbook.md`. The session does the whole phase itself and never delegates.
- Each phase opens a PR into `feat/adaptive-console` and commits its report to `plans/adaptive-console/reports/NN-slug.md`.
- The orchestrator (local session on hz-main, worktree `/root/wt/adaptive-console`) reviews every phase diff in full, runs the Brief's checks and the phone screenshots, merges into the integration branch, updates `runbook.md`, re-imports the plan and moves the phase Issue.
- After Phase 8 and 9 merge, one PR `feat/adaptive-console` → `main`. Docs (Phase 10) after that merge. One Console deploy at the end by the Console release owner.
- One Duet run implements Phases 1–9 in order, one stacked PR per phase (each phase branches from the previous one and its PR targets the previous phase's branch; Phase 1 targets `feat/adaptive-console`). The owner and the orchestrator review all PRs at the end, then merge them in order. D13 ships its default and both presentations stay in the gallery for the owner to choose at that review.

## Per-page playbook (Phases 5–8)

1. Keep the route's `page.tsx`/`layout.tsx` a server component; list its client islands.
2. Replace `ResourceToolbar` with `PageHeader`; build `PageAction[]` on the server; move handlers into `useActionCommands`.
3. Pick the page's top-bar configuration from the survey table.
4. Replace ad hoc `Dialog`/`Sheet`/`BottomSheet`/`AlertDialog`/`DropdownMenu` page actions with `Overlay` and an intent.
5. Replace `DataTable`-based lists with `ResourceList`; give the resource a phone row definition.
6. Remove `useIsMobile`, paired `md:hidden`/`max-md:hidden` trees and arbitrary pixel values.
7. Check `loading.tsx` matches the final geometry; empty, no-results, error, access and offline states come from `design-system/adaptive/states` (Phase 5).
8. Forms use `FormActions` and `useUnsavedChanges` (Phase 6): Save above the keyboard, confirm before discarding, 16px inputs.
9. `checkAdaptivePage` passes (axe, no overflow, light and dark); text at 200% holds; reduced motion respected.
10. Screenshot at 390×844, 768×1024 and 1440×900 in light and dark; update only the visual baselines the page is meant to move (Phase 1 set) and list them in the report.

The full step list with file-level detail is in Brief 07.

## Risks

- **Scope**: 59 `ResourceToolbar` call sites, 21 `DataTable` lists, 47 alert dialogs. Phases 7 and 8 are large; the Briefs list files by group so a session can report partial completion cleanly and the next session resumes.
- **Document scroll** (D07) touches every page. Search for code that reads `[data-console-main]` scrolling (`PhoneTitleBar`, list-detail split, scroll restoration, `IntersectionObserver` roots) before switching.
- **Back history** (D11) may fight Next's router. Phase 2 proves it first in Chromium and WebKit; fallback is close-on-back without a history entry for in-page sheets only.
- **Shared phone list** (`@876/ui/phone-list`) is used by Invoice: changes must be additive and Invoice tests must still pass.
- **No authenticated Playwright in CI**: pages behind login cannot be screenshotted in CI. The `/dev/adaptive` gallery (fixture data, no login, development only) carries the visual and behaviour tests; real pages are checked by hand on a phone at the review gates.
- **Disk on hz-main** is at 90%; the orchestrator clears its leftovers before builds.
- **Projects copy**: 876 Projects shares the design system but is a separate repository; nothing here edits it.

## Verification

- Scoped Vitest per changed file: `pnpm --filter @876/console-app exec vitest run <files> --maxWorkers=1`.
- Type check once per phase: `cd apps/console && node --max-old-space-size=3800 ../../node_modules/typescript/bin/tsc --noEmit`.
- Lint changed files: `pnpm --filter @876/console-app exec eslint <files>`.
- Playwright against `/dev/adaptive` with the phone projects added in Phase 1: `pnpm exec playwright test --project=console-phone-android --project=console-phone-ios --project=console-chromium tests/ui/console/adaptive --trace off`.
- Each phase report attaches screenshots at phone, tablet and desktop sizes.
- Phase 8 ends with: `rg -n "useIsMobile|ResourceToolbar|FloatingActions|DropdownAction\b" apps/console/src` returns nothing.

## Follow-ups (filed or to file)

- INV-548 Invoice adoption; INV-549 Invoice record position line; PROJ-869 Projects usage ring.
- Server-rendered first page for Console lists (after the Phase 1 baseline), filed by the orchestrator when Phase 5 merges.
