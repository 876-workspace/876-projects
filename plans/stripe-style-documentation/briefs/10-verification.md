# Phase 10: Verification

Plan §8 is the acceptance matrix. Read `research/code-map.md` §22 for commands and the Playwright setup.

## Goal

Every row of the acceptance matrix is checked in a real browser against the screenshot fixtures, at 1440, 1280, 1024, 768 and 390 px, in light and dark themes if the app has both. Unit and integration suites pass for the changed packages.

## Owns

Test files only: new Playwright specs under the web app's e2e folder (per code map) and fixture loaders. No product code. If a check fails, report it; the orchestrator assigns the fix.

## Steps

1. Run the scoped test suites for `sdk`, `apps/api` docs, `mcp` docs tools and `src/features/docs`, and the package typechecks. Record each as command, result, observed.
2. Start the app with fixture data (the code map gives the seed or mock approach). Never use production data.
3. Write Playwright specs for every acceptance row. Run with `--trace off`. Take screenshots at each width (deviceScaleFactor 1) and save them to `plans/stripe-style-documentation/reports/screenshots/`.
4. For the access rows, run as a reader without `docs.maintain` and as a maintainer. Assert on the HTML and on the page JSON response.
5. Compare against the four original screenshots: produce a before-and-after pair for each.

## Done when

All matrix rows pass, or each failure is listed with its screenshot and the failing assertion.
