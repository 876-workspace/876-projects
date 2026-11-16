# Phase 7 report: requirement rules

2026-11-16 · Claude Opus (orchestrator session, implemented in place at the owner's request) · Run `imprun_81e630ef23cb438ea4134ab3491b3a7e`, Brief `impbrf_676aa2a236db4e5ead4431d008f27356`.

## Summary

Risky changes owe documentation at every depth. A changed path collects every rule that matches it, and requirements are de-duplicated by the page they point to, keeping the strongest tier. When a changed file belongs to a Software entity that already has a page of the required kind, the requirement points at that page (an update) instead of a new one.

## Files changed

- `sdk/src/docs-rules.ts`: `DocsRule.risk`, `docsSegmentStem()`, segment matchers, `permissions` at `basic` with folder patterns, five new risk rules (`authentication`, `secrets`, `money`, `messages`, `external-integration`).
- `sdk/src/docs-requirements.ts`: `ruleFor` → `rulesFor` (all matches); requirements keyed by target page with the strongest tier; risk-rule naming by the segment that matched; `DocsExistingPage.entityKey`; existing entity page reuse.
- `apps/api/src/modules/docs/docs.units.ts`: passes each page's owning entity key to `resolveDocsRequirements`.
- `apps/api/src/modules/docs/docs.units.repository.ts`: `checkState` also selects `entityId` (one read field; Phase 6 owns the write path of this file, which is untouched).
- Tests: `sdk/src/docs-requirements.test.ts`; `apps/api/src/modules/docs/__tests__/docs.units.test.ts`, `docs.units.repository.test.ts`, `docs.brief.test.ts`, `docs.gaps.test.ts`.

## Decision applied

D11.

## How it works now

- `rulesFor(path, containerType, depth)` returns every path rule that matches. Risk rules ignore depth. Other rules keep their `minDepth`. The fallback `module` rule (no paths) applies only when no path rule matched and none was skipped for depth, and only at its own depth (the `skippedHigherDepth` behaviour is kept).
- `add()` keys requirements by `suggestedUnitKey`. A second rule pointing at the same page adds its path; a stronger tier (contract > behaviour > informational) replaces the rule, tier and text. The requirement id stays `<rule>:<unitKey>` of the winning rule.
- Naming: with a Software owner, the entity key (as before). With an owner whose existing page has the required kind, that page's unit key. Without an owner, a risk rule names the page after the path segment that made it risky (`auth.routes.ts` and `auth.service.ts` both owe `workflow:apps/api/auth`); other rules keep their names.
- `docs.depth`, `docs.gate` and `docs.approval` are unchanged for non-risk rules.

## Risk rules and path patterns

Each pattern matches one path segment's stem (text before its first dot). "Anywhere" terms may follow a prefix (`scoped-auth`, `api-credentials`); "leading" terms must start the segment.

| Rule | Kind | Terms | Real folder and file names they come from |
| ---- | ---- | ----- | ----------------------------------------- |
| `permissions` (now `basic`) | permissions | permission(s), role(s), access, access-policy/policies, authoriz…, guard(s), rbac, acl; the old file pattern is kept | 876-projects: `access`, `app-access`, `module-access`, `local-access`, `access-policies`, `roles`, `permissions`, `guard`, `work-authorization*`; 876: `access`, `access-requests`, `access-policies`, `roles`, `guards`, `data-access`, `permissions` |
| `authentication` | workflow | anywhere: auth, authn, authentication, oidc, oauth(2), sso, saml, login, logout, sign-in/out/up, passkey(s), mfa, session-cookie(s), service/api/access/refresh-token(s); leading: session(s), token(s) | 876-projects: `auth`, `service-auth`, `oidc`, `oauth`, `login`, `session-cookie`, `auth-methods`, `providers/identity/oidc.ts`; 876: `auth`, `scoped-auth`, `auth-attempts`, `login`, `session`, `sessions`, `session-cookie`, `service-tokens`, `oauth-grants` |
| `secrets` | integration | secret(s), vault(s), credential(s), key-management, kms | 876-projects: `one-time-secret`, `service-credential`; 876: `credentials`, `api-credentials`, `credential`, `test-credential` (Console's WorkOS Vault) |
| `money` | business-rule | invoice(s), payment(s), tax(es), tax-rate(s), currency/currencies, amount(s), price(s), pricing, price-list(s), billing, refund(s). The folder directly under `apps/`, `packages/` or `services/` does not count, so `apps/invoice/**` and `apps/billing-api/**` are not all money | 876-projects: `billing`, `invoices`, `currency`; 876: `invoice`, `invoices`, `recurring-invoices`, `payments`, `payment-methods`, `payment-intents`, `payment-terms`, `tax`, `tax-rates`, `currencies`, `prices`, `price-lists`, `pricing`, `refunds`, `billing-engine`, `billing-accounts` |
| `messages` | message | email(s), mail, mailer(s), sms, notification(s), reminder(s), and (email\|mail\|sms\|message\|notification)-template(s) | 876-projects: `notifications`, `notification-preferences`, `reminders`; 876: `email`, `email-connections`, `notification-outbox`, `reminders`, `document-email-attachments` |
| `external-integration` | integration | webhook(s), oauth(2), google, provider(s), connector(s), integration(s), workos, stripe, twilio, resend, postmark, sendgrid | 876-projects: `webhooks`, `webhook-endpoints`, `providers`, `google`, `workos`; 876: `providers`, `payment-providers`, `accounting-providers`, `workos`, `workos-webhooks`, `twilio`, `twilio-webhooks`, `oauth` |

Scan: `git ls-files` of both repositories (876 read only), excluding tests, Markdown, JSON, CSS and `dist`, split into segments and grepped for the brief's keywords.

## Checks

| Command | Result | Status |
| ------- | ------ | ------ |
| `cd sdk && npx vitest run --maxWorkers=2` | 217 files, 2165 tests passed | observed |
| `cd sdk && npx vitest run --maxWorkers=2 src/docs-requirements.test.ts` | 39 tests passed | observed |
| `cd apps/api && npx vitest run --maxWorkers=2 src/modules/docs` | 32 files passed, 4 skipped (DB suites), 317 tests passed | observed |
| `tsc` over `docs-rules.ts`, `docs-requirements.ts` and the Phase 5 files (scoped program) | exit 0 | observed |
| `tsc` over `docs.units.ts`, `docs.units.repository.ts` (scoped program) | 0 errors in the changed files; 110 errors in unrelated modules of the scoped program, which resolves the SDK differently from the package build. Not compared with the base commit | observed |
| Whole API typecheck | not run: out of memory on this host | could not run here |
| DB-backed `pnpm test:api:docs-db` | not run (needs the scratch database) | not run |

New tests: `permissions.ts` owes a permissions page at basic, standard and extensive; `auth.routes.ts` owes the sign-in workflow at basic and the endpoint plus the workflow at standard; `permissions.routes.ts` owes endpoint and permissions; two files bound to one entity owe one page; an entity's existing page is named instead of a new one (SDK and API); an email template path owes a `message` page (and a money page when under `invoices/`); one path per risk rule at basic; four non-risk paths owe nothing at basic (`apps/invoice/src/app/layout.tsx`, `agent-sessions.ts`, `src/features/templates/template-list.tsx`, `docs/authoring.ts`).

## Changed existing tests (deliberately)

- `docs-requirements.test.ts`: "filters path rules by depth" now expects the invoices money page at every depth; "permissions.ts only at extensive" became "at every depth" (both are D11's intended change).
- `docs.units.test.ts`, `docs.brief.test.ts`, `docs.gaps.test.ts`: fixtures that used `invoices` to test non-risk depth filtering and naming now use `customers`, so they keep testing what they were written for. `docs.units.repository.test.ts`: the `checkState` select includes `entityId`.

## Deviations

- **`template` alone is not a message pattern.** The brief lists it, but in this repository `templates` means Issue, Project and document templates (`src/features/templates`, `apps/api/src/modules/templates`, `document-templates`). Only email, mail, SMS, message and notification templates count.
- **`session` and `token` must start a segment**, so `agent-sessions`, `harness-sessions` and `upload-session` (agent work, not sign-in) are not authentication.
- **Authentication pages are `workflow` pages** (the brief allows workflow or integration). OAuth connections also match `external-integration`, which owes the integration page.
- **Container roots are not money** (`apps/invoice`, `apps/billing-api`), or every file of those apps would owe a money page.

## Left for other phases

- Phase 6/8: `docs_check` shows the risk requirements with their `requires` text; guidance §6 already tells orchestrators to write or review these pages.
- `docs.gaps.ts`, `docs.reconcile.ts` and `docs.brief.ts` still call the resolver without owners (unchanged; code map §19). They get all-matches and risk rules, but not entity page reuse.
- Design `tokens.ts` files outside CSS would count as authentication; none exist in either repository today.
