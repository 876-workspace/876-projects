# Standalone, open-source restructure

Goal: 876 Projects is the architectural root. Everything in the repository
exists because Projects needs it.

## Target shape

```
src/
  app/            Next.js routes
  features/       product features (projects, issues, docs, delivery, time, …)
  components/     shared UI, including the former @876/ui primitives
  design-system/
  domain/         Projects contracts (former @876/projects)
  server/         API services, Prisma, auth (former apps/projects-api)
  ai/             catalog, branding, harness detection, runtime
  integrations/   876 platform clients behind Projects-owned interfaces
  lib/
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
dependencies. Projects still calls 876 platform services over HTTP:
Core (`API_URL`: sessions, memberships, permissions, modules, feature flags),
Billing, Work, Time, Storage and Widgets. A fresh clone cannot sign in or load
a workspace without them.

Each of those calls moves behind a Projects-owned interface in
`src/integrations/876/`. A later phase decides whether open-source users get
local providers (auth, flags, storage in the Projects database) or connect to
hosted 876 services.

## Phases (one PR each)

1. Root cleanup: history documents into `docs/history`, remove the leftover
   `apps/api` and `apps/console` fragments, product-first README.
2. Delete unused packages and inline the single-caller ones.
3. UI collapse: `ui`, `projects-ui`, `time-ui`, `work-ui`, `access-ui`,
   `editor`, `settings`, `ai-branding` into `apps/projects/src`.
4. Domain collapse: `projects`, `time`, `work`, `workspace`, `account`,
   `storage`, `billing`, `reports`, `platform`, and a pruned `core`, into
   `src/domain` and `src/integrations/876`.
5. Flatten: `apps/projects` to root `src/`, `apps/projects-api` to
   `src/server`, executables to `mcp/` and `cli/`; one root `package.json`
   plus the two publishable ones. Repoint both Vercel projects and redeploy.
6. Open-source readiness: LICENSE, CONTRIBUTING, SECURITY, `.env.example`,
   replace `UNLICENSED` markers, secret scan of the full git history
   (1,546 commits inherited from the monorepo; publish with fresh history if
   anything is found), update `.agents/rules` paths.
7. Self-hosting providers, if chosen.

Each phase must pass `pnpm typecheck`, the product test suites and a preview
deployment before merge. Phases 3–5 move thousands of files, so they run after
open PRs merge, to avoid conflicts.
