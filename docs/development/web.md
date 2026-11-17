# Projects app

Next.js frontend for Projects, Issues, Goals, Delivery and Progressive Docs.

The Agents page at `/agents` displays agent sessions and worker trees. Home reads `agentSessions.list({ state: 'live', limit: 5 })` and polls the `/api/agent-sessions` proxy. Access uses the `projects-agents` feature flag together with delivery permissions.

Docs readers use the shared project-scoped pages, revisions, search and coverage APIs. Agents check source coverage with the `docs.check` workflow and publish units with the `docs.write` workflow.

Run `pnpm --filter @876/projects-app dev`, `pnpm --filter @876/projects-app typecheck`, and `pnpm --filter @876/projects-app test` from the workspace root.
