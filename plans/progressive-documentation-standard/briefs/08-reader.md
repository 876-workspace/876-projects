# Phase 8: Reader (index)

The Docs reader starts at the feature page, shows how far each page can be trusted, shows what is documented and what is not, and lays reference out like Stripe's.

## Decisions that apply

- **D01** (amended by **D27**): no layers for authoring; readers navigate products and doc sets; the feature page is where understanding of a feature starts.
- **D22**: a feature page states what it does, names each rule with a link, and names the mechanism with a link.
- **D05**: "The reader shows the plain-words section first on every page that has one."
- **D15**: one trust line under every page title, built from stored state.
- **D11**: coverage is the gap computation, totalled; "Document this area" creates an Issue and launches nothing.
- **D31**: Coverage lives in Maintain (Phase 15 moved it there); 08c changes its data, not its place.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `08a-feature-first-pages.md` | Plain words first; the feature page's rules and "built on" blocks | Gemini Flash High |
| `08b-trust-line.md` | The trust line and unconfirmed markers | Gemini Flash High |
| `08c-coverage-view.md` | Coverage per Application and Product Area; "Document this area" | Gemini Flash High |

Order: 08a, 08b, 08c, after Phase 16c. One writer at a time: all three edit `src/features/docs/`. The two-column reference layout that was 08d is built in Phase 16c (D33).

Every child brief reads `.agents/rules/frontend/index.md` first and only the rows that match its work. A brief that adds or changes a route also reads the matching guide in `node_modules/next/dist/docs/` before writing code.

## Done when

A feature page shows its purpose first, then its rules and what it is built on; a draft page says it has not been checked against the code; Maintain's Coverage totals equal `docs_gaps` totals.
