# Signed-in pages are tested with a saved session from a test operator

## Context
Console checks every request's session against Core (`apps/console/src/lib/auth/session.ts`, `getSession()` from `@876/auth/next`), and the repository's Playwright suite has no signed-in setup: `tests/ui/console/public.spec.ts` covers only the public boundary. The adaptive layer changes every signed-in page, so the phases need real-page checks (layout, back, accessibility, visual baselines), not only the gallery. The cloud implementation sessions cannot sign in at all.

## Decision (accepted by the owner, 2026-12-15)
- No authentication bypass, test-only route or environment flag that skips Core. UI checks never weaken the session boundary.
- Signed-in specs use a Playwright storage state file named by `CONSOLE_E2E_STORAGE_STATE`, kept outside the repository (for example `/root/.876/console-e2e/storage.json` on hz-main, mode 600). Without it they skip with a clear reason.
- The file comes from a dedicated Console test operator: an account with read-only Console permissions (no danger-zone permission), MFA by TOTP with the secret in hz-main's environment, never in the repository. The orchestrator signs it in headless with a small script and refreshes the file when it expires.
- Cloud sessions verify with the gallery and unit tests; the orchestrator runs the signed-in specs during each review.

## Setup
The orchestrator creates the test operator account and the sign-in script before the final review (CON Issue "Console test operator and saved sign-in for UI tests"). Duet does not need it.

## Consequences
With the account: every phase gets real-page Playwright, accessibility and visual checks. Without it: real pages are checked by hand at the gates, and regressions between gates can go unnoticed until review.
