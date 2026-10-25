# Contributing to 876 Projects

Thanks for contributing! This repository contains the 876 Projects tracker:

| Surface    | Path         | Stack                             |
| ---------- | ------------ | --------------------------------- |
| Web app    | `.`          | Next.js 16, React 19              |
| API        | `src/server` | Express 5, Prisma 7, PostgreSQL   |
| MCP server | `mcp`        | MCP server and agent CLI commands |

## Prerequisites

- Node.js 22 (engines require `>=22.13`)
- pnpm 11.3.0 (pinned via `packageManager`; use `corepack enable` to pick it up)

## Getting started

```sh
pnpm install --frozen-lockfile
pnpm --filter @876/projects-api generate
pnpm dev
```

`pnpm dev` runs the API and web app in parallel; `pnpm dev:mcp` starts the MCP
runtime. Each app documents the environment variables it reads in its own
`.env.example` file — copy it to `.env` and fill in values locally. Real
credentials stay in git-ignored environment files; `.env.example` files are the
only env files committed.

Persistence tests use the guarded isolated loopback Postgres database described
by `src/server/vitest.docs-db.config.ts`; never point them at a hosted
database.

## Common commands

| Command             | What it does                         |
| ------------------- | ------------------------------------ |
| `pnpm dev`          | Run the API and web app in parallel  |
| `pnpm dev:mcp`      | Run the MCP server                   |
| `pnpm test`         | Run the product package test suites  |
| `pnpm typecheck`    | Typecheck the product packages       |
| `pnpm lint`         | ESLint across the product packages   |
| `pnpm format:check` | Prettier check across the repository |

## Commit style

Follow Conventional Commits. Recent history uses `<type>(<scope>): <subject>`
with the scope naming the touched package, and `!` for breaking changes:

```text
feat(projects-app): add goal detail filter
refactor(projects-mcp)!: use goal contracts throughout tools
fix(projects-api): harden session verifier JWKS fallback
```

Types seen here include `feat`, `fix`, `refactor`, `test`, `docs`, and `chore`;
common scopes are `projects`, `projects-app`, `projects-api`, and
`projects-mcp`. Use `!` or a `BREAKING CHANGE:` footer whenever a change breaks
existing behavior, and prefer imperative subjects under ~72 characters.

## Pull requests

- Keep each PR focused on one change; announce breaking changes clearly.
- Run `pnpm test`, `pnpm typecheck`, `pnpm lint`, and `pnpm format:check`
  locally before requesting review.
- PR titles follow the same Conventional Commit style so the history stays
  type-scoped.
- Include tests for behavior changes. Integration suites live next to the
  modules under `src/modules/*/__tests__`.
- Do not commit real secrets; add example variables like the committed
  `.env.example` files when a change introduces new configuration.

## License

By contributing, you agree that your contributions are licensed under the
license at LICENSE (AGPL-3.0-only) that already covers this repository.

The root workspace owns the web app and API. Use `pnpm test:web`, `pnpm test:api`, `pnpm --filter @876/projects test`, and `pnpm --filter @876/projects-mcp test`. See [development](docs/development/README.md) and [deployment](docs/development/deploy.md).
