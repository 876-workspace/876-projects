# Shared rules

- Read `.agents/rules/database-schema.md` (monorepo copy until Phase 1 lands) and this plan's §5 before editing a schema.
- Workers edit and report; never commit, push, deploy, or connect to hostbox or Neon. The orchestrator runs every production migration.
- No `prisma migrate dev`, `db push` or `reset`. Generate SQL with `prisma migrate diff`.
- Use a throwaway local PostgreSQL only, on its own port, and remove it when finished.
- Run heavy checks through `eight76 heavy`. Scoped suites only; the orchestrator runs full suites.
- No compatibility code, no version fields, no changes to API or SDK response shapes.
- Report every command and its real result. Say not-run when not run.
