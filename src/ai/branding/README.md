# @876/ai-branding

Canonical visual identity for AI providers, models, harnesses, and
organizations. Answers "how should that identity look in the UI" while the AI
Runtime Catalogue answers "what ran".

## Layout

- `assets/<category>/*.svg` — bundled brand assets (single source of truth).
- `assets/sources.json` — provenance metadata per asset (source, monochrome,
  verification). Generation fails closed when an asset has no entry.
- `src/manifest.ts` — generated manifest (do not edit; run
  `manifest:generate`). Maps every `iconKey` to its served URL and metadata.
- `src/resolver.ts` — fallback chains: model icon → provider icon → initials;
  harness icon → organization icon → initials. A harness never borrows an
  unrelated provider logo.
- `src/react/ai-brand-icon.tsx` — app-agnostic mark: bundled `<img>` or
  initials, always decorative (`aria-hidden`) next to identity text.

## Consuming apps

Apps serve the bytes from their own `public/` dir (predictable deployment,
PWA/offline safe, no API dependency):

```bash
node ../../src/ai/branding/scripts/sync-public.mjs ./public
```

Run from the consuming app directory; absolute destinations are also accepted.
`.` includes this in `dev` and `build:next`, including Vercel's direct
build entrypoint, so the manifest URLs resolve on fresh checkouts.
Custom (non-bundled) branding stays a future 876 Storage concern;
the resolver already accepts an overriding manifest for that seam.

## Icon sources

Precedence for new assets: verified manual override → official vendor asset →
models.dev → Lobe Icons → Simple Icons → trusted ecosystem source → fallback initials.
Record the source in `sources.json`; when brand usage is ambiguous, prefer
initials over copying an uncertain asset. SVGs must be sanitized (no scripts,
external resources, event handlers, or foreign objects).

## Commands

```bash
pnpm ai-icons:audit --catalogue-json <path>  # coverage + invariants (static without catalogue input)
pnpm ai-icons:sync --catalogue-json <path>   # dry-run acquisition for missing keys
pnpm ai-icons:sync harnesses/cursor --apply  # fetch, sanitize, write, regenerate manifest
```

`sync` probes models.dev and pinned upstreams (`scripts/slug-overrides.json`: Lobe Icons
1.95.1, Simple Icons 16.35.0) with per-key slug overrides, sanitizes every
fetch, and reports unresolvable keys instead of inventing branding. Bump
upstream versions deliberately and re-verify bytes before committing.

`--catalogue-json` accepts
`{ providers, models, harnesses, organizations }` entity lists with
`key`/`iconKey`/`providerKey`/`organizationKey` fields (see the audit
coverage section). CI runs the static half only: manifest freshness, SVG
sanitization, and the package suites — coverage gaps never fail a build.

Note: invoke the audit as `ai-icons:audit` (or `pnpm --filter
@876/ai-branding run audit`); a bare `pnpm audit` is pnpm's own vulnerability
command.
