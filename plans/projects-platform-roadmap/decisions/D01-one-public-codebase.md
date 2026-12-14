# One public product and codebase with no mandatory private dependency

Status: accepted (proposed by the external review and the orchestrator; owner 2026-12-14)

## Decision

There is one 876 Projects codebase and one release for self-hosted and 876-hosted deployments. No Community and Cloud editions. A standalone build installs, starts and passes its tests without any private package, account or service.

## Consequences

Hosted value comes from integration, hosting and support, not from features withheld from the public code. Advanced features are optional modules, never edition-specific.
