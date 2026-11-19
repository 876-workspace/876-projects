# Phase 4: Reader — scroll-spy, continuous reference mode, code panel follows the active section, deep links

Role: implementer (UI). Model: Claude Opus on agy (medium). Owns: `src/features/docs/**` (reader components, new `docs-scroll-context.tsx`), `src/app/**/docs/**` route files only where deep links need them, and tests next to each.

## Binding spec
`plans/ecosystem-docs-engine/research/docs-engine-spec.md` §5 (Reader behaviour: scroll-spy, continuous reference mode, code panel, URL rules) is the specification. Implement all of §5 exactly; where it says [inferred], choose and record it. Reuse the existing shell (`docs-shell.tsx`, `docs-reference.tsx`, `docs-code-panel.tsx`, `docs-data.tsx`); do not build a second reader. Fix the duplicate inline code column in `docs-reference.tsx` the spec mentions.

## Rules
- Plain, accessible UI: `aria-current` as the spec says, keyboard reachable, works without JS for the first section (server render), respects `prefers-reduced-motion` for smooth scroll.
- No new dependencies. No `next build` on this machine (disk). No edits outside Owns. Another worker is in `apps/api/**`, `cli/**`, `sdk/**`: do not touch them.

## Done when
- Unit tests for the scroll-spy picker (topmost intersecting, 96 px fallback, top-of-page, 700 ms click lock), continuous mode URL/hash updates (replaceState, no history spam), code panel switching, and deep-link landing.
- `pnpm vitest run src/features/docs` passes and `pnpm tsc --noEmit -p .` shows no new errors in Owns files (list any pre-existing ones).

## Continuation (2026-11-19 00:17, Gemini Neon xhigh)
An Opus attempt ran out of quota mid-edit. It left: changes to `docs-code-panel.tsx`, `docs-data.tsx`, `docs-feature-links.tsx`, `docs-feature-data.ts`, and new `docs-detail.tsx`, `docs-scroll-context.tsx`. Its last words were "append the following panel to docs-code-panel.tsx" and "write docs-detail.tsx with the moved code plus the new props", so code was being moved out of `docs-data.tsx` (367 lines deleted) and may be incomplete or missing. First check nothing was lost (`git diff src/features/docs`), restore any removed behaviour into the new file, then finish every step. List the pre-existing edits you kept, changed or removed.
