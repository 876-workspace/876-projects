# Phase 8: Reader (index)

The Docs reader starts at the feature page, shows how far each page can be trusted, shows what is documented and what is not, and lays reference out like Stripe's.

## Decisions that apply

- **D01**: "There are no layers… The feature page is where understanding starts… A reader never needs to know what kind of page they are on."
- **D22**: a feature page states what it does, names each rule with a link, and names the mechanism with a link.
- **D05**: "The reader shows the plain-words section first on every page that has one."
- **D15**: one trust line under every page title, built from stored state.
- **D11**: coverage is the gap computation, totalled; "Document this area" creates an Issue and launches nothing.
- **D25**: callable reference pages have description and types in the centre and code on the right.

## Child briefs

| Brief | What | Worker |
| ----- | ---- | ------ |
| `08a-feature-first-pages.md` | Plain words first; the feature page's rules and "built on" blocks; one Reference entry per Application | Gemini Flash High |
| `08b-trust-line.md` | The trust line and unconfirmed markers | Gemini Flash High |
| `08c-coverage-view.md` | Coverage per Application and Product Area; "Document this area" | Gemini Flash High |
| `08d-reference-layout.md` | Two-column layout for callable and object reference pages | Gemini Flash High |

Order: 08a, 08b, 08c, 08d. One writer at a time: all four edit `src/features/docs/`.

Every child brief reads `.agents/rules/frontend/index.md` first and only the rows that match its work. A brief that adds or changes a route also reads the matching guide in `node_modules/next/dist/docs/` before writing code.

## Done when

A feature page shows its purpose first, then its rules and what it is built on; a draft page says it has not been checked against the code; coverage totals equal `docs_gaps` totals; an `sdk-method` page shows parameters in the centre and the example on the right.
