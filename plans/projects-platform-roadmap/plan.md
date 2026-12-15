# 876 Projects platform architecture standard

Project: PROJ
Issue: PROJ-854
Goal: 876 Projects open-source platform roadmap

Owner, 2026-12-14: an external architecture review of the roadmap accepted its direction and asked for roadmap-wide rules, so each child Goal's orchestrator follows one standard instead of reinventing it. This plan holds that standard, the minimum standalone product and the execution order. It has no phases of its own; every child Goal's plan cites these Decisions. Accepted as proposed; later orchestrators may revise through new Decisions.

## Summary

Projects is one public codebase. It owns project management (projects, issues, goals, cycles, plans, decisions, runs). Supporting business domains (customers, requests, Work, Time, Billing, storage, identity) sit behind small provider contracts with a local implementation and, when hosted, an adapter to the 876 service that owns the record. Provider contracts remove duplicated application code and coupling; they do not by themselves remove duplicated business rules. Shared rules move into domain packages later, where justified (D10), and never block delivery.

## The business domain standard

Every supporting domain (Customers first, then Requests, Work, Time, Storage and sign-in) delivers all of these before its Goal closes (D03):

| Requirement | Expected outcome |
| --- | --- |
| Domain contract | Provider-neutral operations in the public SDK; no hosted service named |
| Local implementation | Works with no private infrastructure |
| Hosted implementation | Delegates to the authoritative 876 service, inside the private package |
| Capabilities | Advertised by the provider; optional UI follows them |
| Permissions | The domain's own permissions, enforced at the Projects API |
| Entitlements | Independent of other domains (Customers never needs Invoice or Billing) |
| Module registration | Capability-aware, in the built-in module registry |
| Resource ownership | One authoritative source per domain and tenant, written down in the plan |
| Error handling | Same error codes and states across providers; unsupported, disabled, unavailable and unauthorized kept distinct |
| Provider migration | Explicit command or documented procedure; never silent |
| Contract tests | One conformance suite run against local and hosted |
| Documentation | Public setup page and provider-authoring page |
| Activity | Changes appear in the resource's activity timeline the same way for both providers |

## Minimum standalone product

A standalone install is complete when all of these work with no 876 account:

| Capability | Minimum |
| --- | --- |
| Authentication | Password and configurable social or OIDC sign-in |
| Identity and administration | Users, organizations, memberships, roles, permissions, settings |
| Projects, Issues, Goals | Full native functionality |
| Customers | CRUD, contacts, project links |
| Requests | Basic customer request management |
| Work | Tasks, reminders, calendar |
| Time | Time entries, timesheets |
| Billing | Project invoice drafts |
| Storage | Local disk and S3-compatible |
| Notifications | In-app, email and web push |
| Agent work | Agent coordination, Live view, runs and reports |
| Reporting | Project and execution reports |
| Provisioning | Automatic product defaults |
| Data portability | Export, backup and restore |

Not required standalone: accounting, payment processing, commercial subscriptions, full sales CRM.

## Execution order

Owner, 2026-12-15: the first delivery is a lean project management app. Only the three plans below follow; roadmap items 3 to 13 (sign-in, storage, inbox, scheduling and the rest) wait for a later plan.

| Order | Work | Status |
| --- | --- | --- |
| 1 | Customers page fix (PROJ-817, Customers Phase 1) | Done |
| 2 | Baseline audits (PROJ-814, PROJ-815) | Done |
| 3 | AI usage ring and sheet (PROJ-837) | Done |
| 4 | Provider registry, plan `provider-registry`, branch `feat/provider-registry` (PROJ-825 to PROJ-827) | Planned |
| 5 | Product modules and navigation, plan `product-modules-and-navigation`, branch `feat/product-modules-and-navigation` (PROJ-822 to PROJ-824) | Planned |
| 6 | Customer directory, plan `customer-directory-provider`, branch `feat/customers-provider` (PROJ-818 to PROJ-821) | Planned |

Build order across the three: registry Phase 1, then Customers Phase 2, then modules Phase 2, then Customers Phases 3 and 5, then registry Phase 2 with Customers Phase 4 in one release, then the remaining phases and documentation. Each phase is one pull request into its plan's integration branch.

## Decisions

- D01 One public product and codebase with no mandatory private dependency
- D02 Projects owns project management; supporting domains use provider contracts
- D03 The business domain standard
- D04 One authoritative source per domain and tenant, no cross-service database access
- D05 No silent fallback to local writes during remote outages
- D06 Modules, permissions, entitlements and providers are separate concepts
- D07 Provider capabilities decide optional functionality, and failures stay isolated
- D08 Authentication is separate from identity and provisioning; commercial provisioning stays outside
- D09 Provider changes need explicit data migration
- D10 Shared business rules are extracted incrementally
- D11 Public SDKs and contracts stay provider-neutral; hosted code stays in the private package
- D12 Standalone is first-class and verified continuously in CI

## Risks

| Risk | Mitigation |
| --- | --- |
| Local and hosted drift | Shared conformance suites (D03) |
| Customers tied to Invoice or Billing subscriptions | Independent customer entitlements (D06) |
| Provider contracts grow too large | Small domain-specific contracts |
| Standalone becomes second-class | Standalone CI and end-to-end tests (D12) |
| Shared-package extraction delays delivery | Incremental extraction (D10) |
| Service outages break Projects | Section-level isolation (D07) |
| Duplicated customer records | One authority per domain (D04, D05) |
| Private assumptions in public code | Source boundary check in CI (D11, D12) |
| Every supporting domain becomes a full SaaS product | The minimum standalone table above caps scope |

## Out of scope

Implementation. Each child Goal plans and delivers its own work under these rules.
