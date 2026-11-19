# Phase 5b: Markdoc renderers, four layers in nav, "Using it / How it's built" toggle, Under the hood links

Role: implementer (UI). Model: Gemini Neon xhigh. Owns: `src/features/docs/**` (new `markdoc/` renderer folder, nav, toggle), `src/features/exhibits/registry.ts` only if a renderer must reuse an exhibit, and tests next to each.

## Binding spec
`research/docs-engine-spec.md` §1 (four layers, D04: Guides, Reference, Internals, Operations), §3 (page formulas: what each page type shows and where, including the "Using it" / "How it's built" behaviour), §4.2 (every tag: render each one), §5.4 (URL and layer switch rules). The tag registry, parse and validate already exist in `sdk/src/docs-markdoc/` (import from `@876/projects/docs-markdoc`). Do not change them; if something is missing there, list it under Not done.

## Steps
1. One React renderer per tag in §4.2 using Markdoc's React renderer with the SDK schema; no `dangerouslySetInnerHTML`; links and images only for the schemes the validator allows.
2. Page view uses the renderer for Markdoc content; existing non-Markdoc pages keep working.
3. Left nav groups by the four layers in §1.
4. "Using it / How it's built" toggle as §3 describes: collapses "How it's built" and `{% source %}` content in Using it mode, opens it in How it's built mode; state in the URL per §5.4 so links keep the mode.
5. `{% under-the-hood %}` renders links to the underlying API/service operations.

## Rules
Accessible (toggle is a real button group with `aria-pressed`, keyboard reachable), server-rendered, no new dependencies (`@markdoc/markdoc` is already in the SDK). No `next build`. Do not touch `apps/api/**`, `cli/**`, `sdk/**`, `mcp/**`.

## Done when
A render test per tag (valid input renders the right structure; forbidden content never reaches the DOM), nav-layer and toggle tests; `pnpm vitest run src/features/docs` passes; typecheck shows no errors in Owns files.
