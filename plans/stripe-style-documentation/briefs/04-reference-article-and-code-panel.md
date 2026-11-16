# Phase 4: Reference article and code panel

Decisions: D05 (reader fields), D08, D10 (`endpoint` and `data-model` shapes). Read `research/code-map.md` §14. Depends on Phases 2 and 3.

## Goal

An operation page reads like Stripe's:

- centre: title, one-sentence summary, auth sentence, parameter table, returns, errors, side effects;
- right: method and path, request tabs, response.

## Confirm first

- How params, body, responses and errors render today, and where the curl base URL comes from (code map §14).
- Whether a syntax highlighter is already a dependency of the web app (code map §14). If none, use plain `<pre>` with the existing code styles and report the gap. Do not add a dependency unless Phase 0 authorizes one by name.

## Owns

`src/features/docs/components/docs-reference.tsx`, `docs-code-panel.tsx`, `src/features/docs/docs-page-view.ts`, `docs-section-body.tsx`, and their tests.

## Steps

1. **Centre article for `endpoint`:**
   - title (or computed label for virtual operations, with the anchor from Phase 3);
   - `summary`;
   - one auth sentence (reader tier);
   - **Parameters**, grouped Path, Query, Header, Body. Each row shows name (monospace), type, "Required" or "Optional", default, the description, the allowed values each with its meaning, and nested children indented under their parent;
   - **Returns**;
   - **Errors**: code and when it happens;
   - **Side effects**.
   - Method and path appear as a small line under the title, never as the title.
2. **Legacy prose.** When a legacy page has no structured `params`, render its stored prose as is, under its own heading. Do not parse or invent rows.
3. **`data-model` (object).** Attributes as name, type, flags (nullable, expandable), description, and enum values with meanings. Right column: the stored example object if present.
4. **Code panel:**
   - method and path line;
   - a Request block with language tabs only for languages that have an example (curl from the contract; TypeScript when an `sdk-method` page or TypeDoc entry exists for the operation);
   - a Response block with the documented example, or "No example response yet" and the status codes.
   - Base URL: the OpenAPI server URL, then the Project's configured public API origin. If neither exists, show the path alone. Never `localhost`, unless the example is stored with a "Local development" label, which is shown.
   - Copy buttons per block.
   - Code wraps or scrolls inside its block. The page never scrolls sideways.
5. **Language preference.** Keep the stored preference. Fix any hydration flash the code map reports.

## Tests

Over the fixtures:

- the fleet page shows a `machine` row (string, optional) when structured params exist; otherwise its prose unchanged;
- no `localhost` in the panel;
- "No example response yet" when none;
- tabs only for available languages.

Run the web docs tests (code map §22).

## Done when

Plan §6, Phase 4 row.
