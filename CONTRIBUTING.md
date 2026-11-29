# Contributing to 876 Projects

Thanks for helping. This repository holds the whole product: the Next.js web
app, the Express API and its Prisma schema, the SDK, the MCP server and the
`eight76` CLI.

## Before you start

- Node.js 22.13 or newer.
- pnpm 11.3.0 — run `corepack enable` once and the pinned version is used.
- PostgreSQL for anything that touches the database.

Read [README.md](README.md) for the self-hosting setup; it lists the variables a
working installation needs.

## Set up a working copy

```sh
pnpm install --frozen-lockfile
cp .env.example .env
cp apps/api/.env.example apps/api/.env
pnpm generate
pnpm db:migrate:deploy
pnpm dev
```

`pnpm dev` runs the API on port 4030 and the web app on port 3008. Each package
documents the variables it reads in its own `.env.example`; copy the file and
fill in local values. Only example files are committed — real credentials stay
in git-ignored files.

## Repository map

| Path       | Package              | What lives there                         |
| ---------- | -------------------- | ---------------------------------------- |
| `.`        | `@876/projects-app`  | Web app, shared UI, features and layouts |
| `apps/api` | `@876/projects-api`  | Express routes, modules, Prisma schema   |
| `sdk`      | `@876/projects`      | Typed client, wire contracts, providers  |
| `mcp`      | `@876/projects-mcp`  | MCP server, capture and doctor binaries  |
| `cli`      | `@876/agent-runtime` | The `eight76` command                    |
| `tests`    | —                    | Playwright suites across surfaces        |

Business rules, authorization and persistence belong in `apps/api`. The web
app and the MCP server are adapters over the same API; when a rule matters in
more than one surface it belongs in the API, not in each client.

## Common commands

| Command                                | What it does                           |
| -------------------------------------- | -------------------------------------- |
| `pnpm dev`                             | Run the API and web app together       |
| `pnpm dev:web`                         | Run only the web app                   |
| `pnpm dev:api`                         | Run only the API                       |
| `pnpm dev:mcp`                         | Run the MCP server                     |
| `pnpm test`                            | Web test suite                         |
| `pnpm test:api`                        | API test suite                         |
| `pnpm --filter @876/projects test`     | SDK test suite                         |
| `pnpm --filter @876/projects-mcp test` | MCP test suite                         |
| `pnpm typecheck`                       | Typecheck every product package        |
| `pnpm lint`                            | ESLint across the product packages     |
| `pnpm format:check`                    | Prettier check across the repository   |
| `pnpm check:database`                  | Verify the schema and migration ledger |
| `pnpm check:architecture`              | Verify API workspace boundaries        |

Persistence suites use `vitest.*-db.config.ts` files. Each refuses to run
against anything but its own disposable loopback database, and each file names
the exact host, port and database it expects. Never point them at a database
you care about.

`scripts/verify-self-hosted.mjs` is an end-to-end check of a standalone
installation. Run it against a disposable database with migrations already
applied:

```sh
PROJECTS_TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5432/projects_test \
  node scripts/verify-self-hosted.mjs
```

## Changing the database

- Schema files live in `apps/api/prisma/schema/`.
- Migrations are append-only: add a new directory under
  `apps/api/prisma/migrations/` and never edit one that has shipped.
- `pnpm --filter @876/projects-api db:migrate` refuses to run by design:
  `prisma migrate dev` can reset its target when it detects drift. Generate the
  SQL offline instead and save it as
  `apps/api/prisma/migrations/<timestamp>_<name>/migration.sql`:
  `pnpm --filter @876/projects-api exec prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema --shadow-database-url <throwaway local Postgres> --script`.
- Apply pending migrations with `pnpm db:migrate:deploy`.
- `pnpm generate` regenerates the Prisma clients. Generated clients under
  `apps/api/src/db/generated` are not hand-edited.
- Run `pnpm check:database` before opening a pull request that changes the
  schema, a migration or the baseline.

## Code conventions

- TypeScript everywhere, strict mode; no `any` without a comment explaining it.
- Keep provider and capability boundaries: a feature asks the API for a
  capability and the API asks the selected provider. Do not reach past the
  contract into an implementation.
- Name things with the product vocabulary in [GLOSSARY.md](GLOSSARY.md):
  organization, project, goal, issue, cycle, plan, brief, decision, run,
  execution, document, software entity.
- Add tests for behaviour changes. Put API integration suites next to the
  module under `apps/api/src/modules/*/__tests__`.
- Run `pnpm exec prettier --write` on the files you changed before committing.

## Commit style

Use Conventional Commits, `<type>(<scope>): <subject>`, with the scope naming
the package you touched:

```text
feat(projects-app): add goal detail filter
fix(projects-api): harden session verifier JWKS fallback
refactor(projects-mcp)!: use goal contracts throughout tools
```

Common types are `feat`, `fix`, `refactor`, `test`, `docs` and `chore`; common
scopes are `projects-app`, `projects-api`, `projects`, `projects-mcp` and
`agent-runtime`. Add `!` or a `BREAKING CHANGE:` footer when behaviour breaks.
Prefer imperative subjects under about 72 characters.

## Pull requests

- Keep one pull request to one change, and say what breaks.
- Run `pnpm test`, `pnpm typecheck`, `pnpm lint` and `pnpm format:check` before
  requesting review.
- Include tests for behaviour changes and a short note on how you verified the
  change.
- Do not commit secrets. When a change adds configuration, add an example
  variable to the matching `.env.example` instead of a real value.
- Note user-visible changes in a changeset (`pnpm changeset`) when the change
  touches a published package.

## Reporting a vulnerability

Do not open a public issue for a security problem. Follow
[SECURITY.md](SECURITY.md).

## License

By contributing you agree that your contributions are licensed under
AGPL-3.0-only, the license already covering this repository. See
[LICENSE](LICENSE).
