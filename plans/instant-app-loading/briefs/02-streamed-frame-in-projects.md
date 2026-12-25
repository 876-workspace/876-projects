# Themed first paint and streamed frame in Projects

Issue: PROJ-1192 · Report: `plans/instant-app-loading/reports/02-streamed-frame-in-projects.md`

## Objective

The first bytes of a signed-in page carry the theme, the background colour and the frame skeleton. Access is confirmed after that, and before any page content. Follow D06.

## Scope

Repository `876-workspace/876-projects`.

- `src/app/layout.tsx`, `src/app/manifest.ts`
- `src/app/(app)/layout.tsx`, `src/app/(app)/_components/signed-in-frame.tsx` (new)
- `src/components/shell/frame-skeleton.tsx` (new)
- `src/components/shell/personal-theme-bridge.tsx`
- `src/components/ui/components/theme-script.tsx`, `first-paint-style.tsx` (new)
- `src/lib/auth/session-cookie-presence.ts` (new)
- Tests beside each

## Check first

- `AppLayout` in `src/app/(app)/layout.tsx` is still `async` and awaits `getProjectsContextResult()` before returning, with no `Suspense` above it.
- `grep -rLE "requireAppAccess|requireAppPermission|requireProjectsContext" --include=page.tsx "src/app/(app)"` lists signed-in pages with no access check in the file. Go through the list. A page that passes the check to a child it renders is fine. Fix any page that has none: it was relying on the layout.

## Requirements

### 1. Background before the stylesheet

`FirstPaintStyle` renders an inline `<style>` in `<head>`, before `ThemeScript`:

```tsx
export function FirstPaintStyle({ light, dark, nonce }: { light: string; dark: string; nonce?: string })
```

```css
html{background:LIGHT;color-scheme:light}
@media (prefers-color-scheme:dark){html:not(.light){background:DARK;color-scheme:dark}}
html.dark{background:DARK;color-scheme:dark}
html.light{background:LIGHT;color-scheme:light}
```

Take both colours from the page background token in `globals.css`, exported as constants from one file that the viewport and the manifest also use. Check that nothing paints `body` a different colour before the stylesheet arrives.

The manifest says `#0a0a0a` for `background_color` and `theme_color`, while the viewport says `#111214`. Use the dark page background for both.

`ThemeScript` also sets the `theme-color` tag when the saved choice differs from the system's, so the phone's status bar matches.

### 2. Personal theme

A person can save their own theme colours, applied later by `PersonalThemeBridge`. When it applies them, also save the resulting page background under `876:page-background` in local storage, as `{"light":"#…","dark":"#…"}`. `ThemeScript` applies it to `<html>` when it is present and both values match `/^#[0-9a-f]{6}$/i`. Remove it when the personal theme is removed and at sign-out.

### 3. Layout in two parts

```tsx
export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await hasSessionCookie())) redirect('/login')
  return (
    <Suspense fallback={<FrameSkeleton />}>
      <SignedInFrame>{children}</SignedInFrame>
    </Suspense>
  )
}
```

`hasSessionCookie()` reads cookies only and makes no network call. With local identity it looks for `LOCAL_SESSION_COOKIE`. With hosted identity it looks for `SESSION_COOKIE_NAME` from `@876/projects/shared/core/auth/session-cookie`; confirm that is the cookie the identity provider reads, including when the cookie is split into parts. When unsure, return `true`: the full check still follows.

`SignedInFrame` is today's layout body, unchanged in what it decides. Every `redirect` keeps its target and order.

### 4. Reads that must not hold the frame

Move these out of the frame's wait:

| Read | Now | After |
| --- | --- | --- |
| Unread notifications, triage count and teams | awaited in order | started without `await`, passed as promises, read with `use()` inside small Suspense boundaries; the badge is absent until ready |
| Custom modules in the navigation | awaited | started with the access context's result, streamed into its own navigation group |
| Workspace name and icon | awaited with notifications | the session's organization name shows first; the saved name and icon replace it |
| Personal theme and interaction preferences in `Shell` | awaited | defaults first; `PersonalThemeBridge` and the preferences provider take the promise |

`Shell` becomes synchronous apart from cookies. Attach a `.catch` to every started promise at once, so a failure cannot crash the Worker. A failure means the same as today: no badge, default preferences.

Phone search and the command menu use the triage teams. They must work before the teams arrive and include them afterwards.

### 5. Frame skeleton

`FrameSkeleton` renders the same outer elements as `AppShell` (sidebar area, content, main, phone top bar, dock) with neutral bars, and the Home, list or record skeleton is left to the page. Use the existing size rules (`compact:` and `data-size`), so one piece of HTML fits every width. It reads nothing about the person. The sidebar's saved open or closed state comes from its cookie.

The dock shows its four fixed icons, because they are the same for everyone who sees a dock. If an entry could be hidden for lack of access, use a neutral shape instead.

It has `role="status"` with the label "Loading 876 Projects", and its parts are hidden from screen readers.

Moving from the skeleton to the frame must not shift the layout. Heights and widths come from the same variables.

### 6. Timing

Call `markTiming('frame-visible')` from a small client component inside `FrameSkeleton`, and again from the frame if the skeleton was never shown. Only the first call counts.

## Constraints

- No page content before `SignedInFrame` has finished its checks.
- No name, count or organization in the skeleton.
- Do not touch the portal, sign-in or onboarding layouts, except to add `FirstPaintStyle` through the root layout.

## Tests

- No cookie: redirects to `/login`, and no client is called.
- Cookie present and access never resolving: the rendered stream contains the theme script, the first-paint style and the frame skeleton, and nothing from `children`. Use `renderToReadableStream` with a deferred context.
- Each of signed-out, unavailable, no organization, blocked, inactive member and admin, no permissions, and rejected token: same target as today, and `children` never renders.
- Notifications, triage, preferences and identity each pending forever: the frame still renders.
- Each of those rejecting: the frame renders with defaults.
- `ThemeScript`: ignores a bad saved background, applies a good one, updates `theme-color`.
- A test that fails when a signed-in page has no access check, with an allow list that names the child doing the check.

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/app/layout "src/app/(app)/layout" "src/app/(app)/_components" src/components/shell src/components/ui/components/theme-script src/lib/auth`
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json`
- Run a production build with local identity if your environment allows it, and record `curl -N` output showing the skeleton arriving before the page.

## Acceptance criteria

- [ ] The first bytes of a signed-in page hold the theme script, the background and the frame skeleton.
- [ ] Signed-out visitors get a 307.
- [ ] No protected content renders before access is confirmed, proved by tests.
- [ ] No optional read holds back the frame.
