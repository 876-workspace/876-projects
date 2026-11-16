---
id: D11
status: proposed
date: 2026-11-16
amends: PD-D06
---

# D11: Risky changes owe documentation at every depth; one change may owe several pages

## Context

The `permissions`, `ui-surface`, `runbook` and `package-quickstart` rules have `minDepth: 'extensive'` (`sdk/src/docs-rules.ts`), and the default depth is `standard`, so a change to authorization owes no permissions page by default. `ruleFor()` walks `DOCS_RULES` and returns the first match (`sdk/src/docs-requirements.ts` ~145), so a route file that changes both a contract and an authorization check owes one requirement. Codex raised both. The owner: Invoice's SDK, authentication and "every little thing" must be documented well, because "we cannot afford to mess this up".

## Decision

- **Risk rules apply at every depth** (`minDepth: 'basic'`): permissions and authorization; authentication and sessions; secrets and credentials (WorkOS Vault); money (amounts, tax, rounding, payments); outbound customer messages (email, SMS, notifications); external integrations (OAuth connections, webhooks). Their path patterns are extended by Phase 7 from the code map.
- **A path collects every matching rule.** Requirements are de-duplicated by the page they point to, so one page is never owed twice.
- **Requirements name the owning entity, not the file.** A changed file maps to its owning feature, resource, integration or subsystem through the Software map, and to that entity's existing page when one exists, which is then updated. A new page is owed only when the entity has none.
- The organization's `docs.depth`, `docs.gate` and `docs.approval` keep their meaning and defaults. Only the risk rules ignore depth.

## Why

These are exactly the areas where a mistake costs money, data or trust, and where the owner most needs to read what the code does. Mapping to entities stops the "one page per file" pattern that produced PROJ's route-named pages.
