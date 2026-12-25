# Themed first paint and streamed frame in Projects

## Summary

A signed-in page now sends the theme script, the page background and the frame skeleton first, and confirms access behind them. A visitor with no session cookie still gets a 307. The work is uncommitted on `feature/instant-app-loading-02-streamed-frame-in-projects`. Nothing is deployed.

## Measured

Production Next.js build on Node, local identity, a disposable Postgres 18, with `access/start` delayed by 3 s through a local proxy, read with `curl -N`:

| In the stream | Arrived after | At byte |
| --- | --- | --- |
| First-paint style | 6 ms | 4,419 |
| Theme script | 7 ms | 4,686 |
| Frame skeleton | 8 ms | 6,746 |
| Frame (`Projects sidebar`) | 3,098 ms | 75,354 |
| End of document | 3,459 ms | 153,814 |

| Request | Answer |
| --- | --- |
| `/` with no cookie | 307 to `/login` |
| `/issues` with only `console_sidebar` | 307 to `/login` |
| `/` with a refused local session | 200, then the browser goes to `/login` |

Headless Chromium on the same servers: the sidebar (228 px and 64 px), main column, dock and search button have the same boxes in the skeleton and in the frame, at 1280 × 800 and 390 × 844. No console errors.

## Changes

| Requirement | What changed |
| --- | --- |
| Background before the stylesheet | `FirstPaintStyle` in the root `<head>`; both colours in `components/ui/lib/page-background.ts`, used by the viewport and manifest too |
| Theme colour | `ThemeScript` sets `theme-color` when what it paints differs from the system's |
| Personal theme | `PersonalThemeBridge` saves `876:page-background`; removed with the theme and at both sign-out buttons |
| Layout in two parts | `layout.tsx` checks the cookie and streams; `signed-in-frame.tsx` is the old body with the same checks and redirects |
| Cookie check | `lib/auth/session-cookie-presence.ts` |
| Skeleton | `components/shell/frame-skeleton.tsx` |
| Page checks | `design`, `install` and `workspaces/new` had none and now call `requireProjectsContext()` |

## Changed files

- `src/app/layout.tsx`, `manifest.ts`
- `src/app/(app)/layout.tsx`, `_components/signed-in-frame.tsx` (new), `layout.test.tsx` (new), `layout.page-access.test.ts` (new)
- `src/app/(app)/design/page.tsx`, `install/page.tsx`, `workspaces/new/page.tsx`
- `src/components/shell/frame-skeleton.tsx` (new), `personal-theme-bridge.tsx` and its test, `shell.tsx`, `sidebar.tsx`, `account-sheet.tsx`
- `src/components/ui/components/first-paint-style.tsx` (new), `theme-script.tsx`, `theme-script.test.tsx` (new), `src/components/ui/lib/page-background.ts` (new)
- `src/design-system/layout/sidebar-cookie.ts`
- `src/lib/auth/session-cookie-presence.ts` and its test (new)

## Verification

| Command or check | Result |
| --- | --- |
| `vitest run` on `src/app/(app)/layout`, `_components`, `src/components/shell`, `theme-script`, `src/lib/auth`, `src/design-system` | 85 files, 621 tests passed |
| `vitest run` on `src/app src/lib src/features src/components src/design-system` | 4876 passed, 1 timed out in `docs-bulk-actions.test.tsx` under load. The file passes alone, 11 of 11 |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json` | Passed |
| `pnpm build` (Next.js, webpack) | Passed |
| `eslint` on changed files | 0 errors, 4 warnings on `window.location.assign` lines that were there before |
| `prettier --check` on changed files | `sidebar.tsx` was already unformatted and was left so |
| `curl -N` and headless Chromium | Above |
| OpenNext Workers build, Cloudflare streaming | Not run |
| Hosted identity | Not run |

## Deviations

- Requirement 4 was already met by Phase 3: the optional reads are one request that nothing awaits. They still reach the client through one context, not `use()` inside Suspense boundaries. `layout.test.tsx` shows the frame and page render when that request never answers or fails.
- The cookie check accepts any `…-session` cookie, not only `SESSION_COOKIE_NAME`. The hosted provider reads the Projects API's own `SESSION_COOKIE_NAME`, default `876-session`, which the web app cannot see.
- All four dock destinations can be hidden by access, so the skeleton draws neutral shapes for them. More and Search are drawn as themselves.
- The skeleton shows the product mark and the word "Projects", as the sidebar does. Without text or an image on desktop, first contentful paint would not happen until the frame.
- Edits outside the listed scope: the three pages above, `shell.tsx` and `sidebar-cookie.ts` (one shared reading of the sidebar cookie), `sidebar.tsx` and `account-sheet.tsx` (sign-out).

## Known limitations

- A personal theme holds only a mode and an accent, so the saved background covers the document but not the theme class. When the mode differs from this browser's own choice, the skeleton and frame follow the browser until the personal theme arrives. Fixing that needs `ThemeProvider` to know the saved mode on first load.
- `theme-color` is set at load. Changing the theme during a visit does not update it, as before.
- `frame-visible` from the skeleton does not run while the server is still streaming, because React does not hydrate a pending fallback. The frame's call records it, using the first contentful paint.
- After streaming starts, redirects and layout errors answer 200 (D06).
- `requireProjectsContext` and the other page checks do not look at subscription status. A blocked organization is turned away by the layout, and by a page only through its permissions. A page renders beside the layout, so its data can be in the response while the layout redirects. That was also true of an in-app move before this phase.

## Follow-up actions

- Set `SESSION_COOKIE_NAME=__Host-876-session` on the hosted Projects API, or change the provider's default, after checking what the deployment sets today.
- Decide whether the page checks should refuse a blocked subscription as the layout does.
- Publish the documentation pages for sign-in and the signed-in frame. `docs.check` blocks nothing, but it shows sign-in and the feature as needing no change, using a reason recorded in Phase 1. That reason does not cover this phase.
