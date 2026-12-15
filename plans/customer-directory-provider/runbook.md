# Customer directory independent of Billing: runbook

Integration branch `feat/customers-provider`. One pull request per phase into it; the integration branch merges into `main` when every code phase is in.

| Phase | Brief | Repository | Needs | Status |
| --- | --- | --- | --- | --- |
| 1 | 01-customers-page-without-billing | Projects | none | done (PR 101) |
| 2 | 02-customers-provider-and-local | Projects | provider registry Phase 1 | todo |
| 3 | 03-customers-module-on-the-provider | Projects | Phase 2, product modules Phase 2 | todo |
| 4 | 04-hosted-876-customers-adapter | 876 | Phase 2, provider registry Phase 2 | todo |
| 5 | 05-customers-provider-contract-tests | Projects | Phase 2 | todo |
| 6 | 06-customers-provider-documentation | 876 Projects docs | Phases 2 to 5 | todo |

Order: registry Phase 1 → Phase 2 → Phases 5 and 3 → Phase 4 with the release → Phase 6.

## Duet instructions

Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.

For each phase: branch from the latest `feat/customers-provider`, follow the Brief exactly, run only the tests it names, write the report it names, and open one pull request into `feat/customers-provider` with the Brief's title. Update this table's status in the same pull request. Do not deploy.

## Release

Phases 3 and 4 ship together: hosted Projects needs `CUSTOMERS_PROVIDER=876`, the Core access seed for `customers.*`, and the Phase 3 migration applied before the new API starts.
