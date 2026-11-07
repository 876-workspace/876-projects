# Standalone, open-source restructure

> **Superseded in part by [035 — Projects editions](035-projects-editions.md) (2026-11-07).** Provider selectors now default to `local`; the `876` implementations, Billing and Time providers, and the Time Tracking, Project Finance and Client Portal modules move to Projects Cloud in the 876 monorepo. Remaining delivery is tracked as Phases 1–17 in that record.

Goal: 876 Projects is the architectural root. Everything in the repository
exists because Projects needs it.

## Target shape

```
src/
  app/            Next.js routes
  features/       product features (projects, issues, docs, delivery, time, …)
  components/     shared UI, including the former @876/ui primitives
  design-system/
  server/         API services, auth and providers
  ai/             catalog, branding, harness detection, runtime
  server/providers/  identity, flags, storage, billing, time (876 or local)
  lib/
sdk/              Published @876/projects client and contracts
mcp/              MCP server executable (published to npm)
cli/              agent, guard and broker executables (published to npm)
prisma/
docs/{architecture,development,history}
```

`src/` is the product. `mcp/` and `cli/` stay separate only because they are
published executables that run outside the web app. They keep thin entry points
and their own `package.json` for npm. The API keeps its own deployment
(`server.ts`) but its code lives in `src/server`.

## What the current repository depends on

Importing files per package, outside the package itself:

| Importers | Packages                                                                                                  | Plan                                                         |
| --------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 0         | `widgets`, `agent-runtime`                                                                                | delete `widgets`; `agent-runtime` becomes `cli/`             |
| 1–3       | `device`, `documents`, `types`, `editor`, `platform`, `sdk`, `settings`                                   | inline at the single caller or delete                        |
| 5–13      | `workspace`, `access-ui`, `time-ui`, `billing`, `ai-branding`, `account`, `reports`, `storage`, `work-ui` | move into the owning feature or `src/integrations`           |
| 28–140    | `time`, `work`, `projects-ui`, `ui`                                                                       | move with a codemod                                          |
| 468 / 587 | `core`, `projects`                                                                                        | codemod; prune `core` to what Projects uses; delete the rest |

## Self-contained is more than structure

Collapsing packages removes the `@876/*` indirection, not the runtime
dependencies. Today the web app and MCP server call 876 platform services
directly: Core (`API_URL`: sessions, memberships, permissions, modules,
feature flags), Billing, Work, Time, Storage and Widgets. A fresh clone cannot
sign in or load a workspace without them.

## Target service boundary: one SDK, providers behind the API

```
web app ─┐
MCP/CLI ─┼──►  @876/projects SDK  ──►  Projects API  ──►  providers (chosen by env)
3rd party┘     projects.auth.login()                      ├─ 876 hosted (Core, Billing, Storage…)
               projects.issues.list()                     └─ self-hosted (local auth, flags, storage)
               projects.agents.list()
```

- **One published SDK, `@876/projects`.** Stripe-style resources
  (`projects.<resource>.<method>()`) that talk only to the Projects API. The
  web app, MCP server, CLI and third parties all use it. Nothing outside the
  API calls another service.
- **Providers inside the API.** `src/server/providers/` defines one interface
  per capability (identity and sessions, memberships and permissions, feature
  flags, storage, billing, time), with an `876` implementation and a `local`
  one. Env selects them, for example `IDENTITY_PROVIDER=876|local` and
  `STORAGE_PROVIDER=876|s3|disk`, with service URLs such as `API_URL`.
- **Hosted production** sets the `876` providers and points them at 876
  services. **Self-hosters** use `local` providers backed by the Projects
  Postgres, or point the providers at their own servers.
- The internal `@876/*` service clients disappear; the `876` provider
  implementations absorb what they need.

## Phases (one PR each)

1. Root cleanup: history documents into `docs/history`, remove the leftover
   `apps/api` and `apps/console` fragments, product-first README.
2. Delete unused packages and inline the single-caller ones.
3. UI collapse: `ui`, `projects-ui`, `time-ui`, `work-ui`, `access-ui`,
   `editor`, `settings`, `ai-branding` into `./src`.
4. Service boundary: provider interfaces and `876` implementations in the
   API (`src/server/providers`); move the web app's and MCP server's direct
   Core, Billing, Storage, Time and Work calls behind Projects API endpoints;
   fold `workspace`, `account`, `storage`, `billing`, `reports`, `platform`,
   `work`, `time` and a pruned `core` into the providers or `src/domain`.
5. SDK and flatten: make `@876/projects` the single published SDK; flatten: `.` to root `src/`, `src/server` to
   `src/server`, executables to `mcp/` and `cli/`; one root `package.json`
   plus publishable manifests in `sdk/`, `mcp/`, and `cli/`. Repoint both Vercel projects using [deployment settings](../development/deploy.md); deployment is a separate orchestrator action.
6. Open-source readiness: LICENSE, CONTRIBUTING, SECURITY, `.env.example`,
   replace `UNLICENSED` markers, secret scan of the full git history
   (1,546 commits inherited from the monorepo; publish with fresh history if
   anything is found), update `.agents/rules` paths.
7. `local` providers for self-hosting (auth, memberships, flags in Postgres;
   S3 or disk storage), with setup docs.

Each phase must pass `pnpm typecheck`, the product test suites and a preview
deployment before merge. Phases 3–5 move thousands of files, so they run after
open PRs merge, to avoid conflicts.

Phase 4b (PROJ-6) service routes, provider contracts, environment ownership, and
the remaining web authentication exception are recorded in
[standalone-phase-4b.md](standalone-phase-4b.md).

Phase 5 source layout and verification are recorded in [development](../development/README.md). Authentication now uses the Projects API identity provider; the Phase 4b direct-web-auth exception is retired.
