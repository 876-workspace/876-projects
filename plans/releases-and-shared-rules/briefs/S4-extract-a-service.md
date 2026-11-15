# S4: extract a service with its SDK (procedure)

**Owner:** orchestrator with the user. D16 Stage 4. Example: Billing (`apps/billing-api`, `apps/billing-worker`,
`packages/billing`).

Same as S3 with these differences:
1. All consumers of the SDK must consume it by version first (S2 applied to each consumer, or the SDK published to a
   registry and pinned everywhere).
2. The service's database and migrations move with it; `docs/migrations/portfolio-split/databases.md` records the owner.
3. Contract tests that consumers rely on stay with the service and run on every SDK release.
4. Breaking changes after the move follow D11 across repositories: one Goal, producer first.
