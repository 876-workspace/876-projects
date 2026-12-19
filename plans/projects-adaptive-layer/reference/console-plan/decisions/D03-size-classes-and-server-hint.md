# Screen size, input and performance detection

## Context
`useIsMobile` (`packages/ui/src/hooks/use-mobile.ts`) returns `false` on the server, so phones first receive desktop markup. Console knows only "below 768 or not".

## Decision
Console uses an environment model:

```ts
type SizeClass = 'compact' | 'medium' | 'expanded'   // <768 | 768–1023 | ≥1024
type InputModality = 'touch' | 'pointer'
type DisplayMode = 'browser' | 'standalone'
type PerfTier = 'full' | 'lite'
```

- The server resolves an initial size class from the `876_env_size` cookie, else `Sec-CH-UA-Mobile: ?1` or a phone user agent (`compact`), else `expanded`, and passes it to an `EnvironmentProvider`.
- An inline script in `<head>` (next to `ThemeScript`) sets `data-size`, `data-input`, `data-display` and `data-perf` on `<html>` before first paint and refreshes the cookie.
- `useSizeClass()` uses the server hint as its server snapshot, so hydration matches, then follows the real viewport.
- Tailwind custom variants `compact:`, `touch:`, `standalone:`, `lite:` read the attributes.
- Console stops importing `@876/ui/hooks/use-mobile`.

## Rationale
The first HTML is right for phones, and CSS-only adaptations are right even when the hint is wrong.

## Alternatives considered
Change the shared `useIsMobile`: affects Invoice (D01). CSS only: cannot avoid mounting two heavy trees.

## Consequences
Reading cookies and headers makes routes dynamic; the authenticated `(app)` routes already are. 768 stays the phone boundary, as today.
