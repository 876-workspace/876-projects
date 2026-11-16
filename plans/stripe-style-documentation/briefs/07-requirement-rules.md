# Phase 7: Requirement rules

Decision: D11. Read `research/code-map.md` §19.

## Goal

Risky changes owe documentation at every depth. A changed path collects every matching rule. Requirements point at the owning entity's page, never at a file.

## Confirm first

- Phase 0 confirmed: `ruleFor()` (`sdk/src/docs-requirements.ts:145`) returns the first match. Its only caller is `resolveDocsRequirements` at line ~202. Preserve one subtlety: a rule with no `paths` (a fallback) is skipped when a path rule matched but was above the chosen depth (`skippedHigherDepth`). `rulesFor` must keep that, so a deeper rule does not let a generic fallback through.
- How requirement names are formed today and whether an existing page of the owning entity is looked up.

## Owns

`sdk/src/docs-rules.ts`, `sdk/src/docs-requirements.ts`, `apps/api/src/modules/docs/docs.requirements*.ts`, and their tests.

## Steps

1. Change `ruleFor` to `rulesFor` (all matches) and update callers. De-duplicate requirements by target page key or entity, and keep the strongest tier.
2. Set `minDepth: 'basic'` on the risk rules: `permissions` and authorization. Add rules (each with `requires` text in the existing style, and paths):
   - **authentication and sessions** (`auth`, `session`, `oidc`, `oauth`, `sign-in`, `login`, `token`) → `workflow` or `integration`;
   - **secrets and credentials** (`secret`, `vault`, `credential`, `key-management`) → `integration` with `dataHandling`;
   - **money** (`invoice`, `payment`, `tax`, `currency`, `amount`, `price`, `billing`, `refund`) → `business-rule`;
   - **outbound messages** (`email`, `mail`, `sms`, `notification`, `reminder`, `template`) → `message`;
   - **external integrations** (`webhook`, `oauth`, `google`, `provider`, `connector`) → `integration`.
   - Write the path patterns from the repository's real folder names. The code map and a scan of the 876 monorepo's `apps/invoice`, `apps/console`, `packages/*` folder names give these. List them in the report.
3. **Entity mapping.** Resolve each changed path to its owning Software entity (existing path bindings). The requirement names that entity, and its existing page of the required kind when one exists ("update"). A new page is owed only when none exists. Several files of one entity owe one page.
4. Keep `docs.depth`, `docs.gate` and `docs.approval` behaviour unchanged for non-risk rules.

## Tests

- A changed `permissions.ts` owes permissions at `basic`.
- A route file that also matches the auth patterns owes both.
- Two files bound to one entity owe one page.
- An email template path owes a `message` page.
- Non-risk behaviour is unchanged at each depth (existing tests pass).
- Run the SDK and API requirement tests (code map §22).

## Done when

Plan §6, Phase 7 row.
