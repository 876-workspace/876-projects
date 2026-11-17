# 876 Projects

876 Projects is a project and issue tracker built for teams that work alongside AI coding agents. It tracks projects, issues, goals, docs and time, and shows live agent sessions next to the work they belong to.

| Surface    | Path         | What it is                                  |
| ---------- | ------------ | ------------------------------------------- |
| Web app    | `src/`       | Next.js application                         |
| API        | `apps/api/src` | Express + Prisma service                    |
| MCP server | `mcp/`       | Published MCP executable                    |
| Agent CLI  | `cli/`       | Published harness executables               |
| SDK        | `sdk/`       | Public `@876/projects` client and contracts |

The current roadmap is Progressive Docs, tracked in [Linear](https://linear.app/efesto/project/876-projects-progressive-docs-8a26fa79b019); start with the [shared contract](docs/architecture/agents-docs-contract.md).

Projects was extracted from the 876 monorepo in October 2026. Extraction records live in [docs/history](docs/history/README.md). Identity, billing and storage are still provided by 876 platform services.

## Development

Use Node 22 and pnpm 11.3.0.

```sh
pnpm install --frozen-lockfile
pnpm generate
pnpm dev
```

Configure service credentials and application environment using the package READMEs. The API uses `PROJECTS_DATABASE_URL` for pooled queries and `PROJECTS_DIRECT_DATABASE_URL` for migrations. Keep credentials in ignored environment files. Local Docs needs no GitHub authentication.

`pnpm dev:mcp` starts the MCP runtime. The `docs.check` workflow takes local paths and returns the docs requirements they create, their owning Software entities, freshness and compact templates. The `docs.write` workflow publishes source-anchored documentation units; identical payloads replay the original atomic publication. the `docs.init` workflow maps a repository's applications and packages onto the Software map from manifests. Repository writes default to disabled.

Run `pnpm test` and `pnpm typecheck` for the product packages. Persistence tests use the guarded isolated loopback Postgres database described by `apps/api/src/vitest.docs-db.config.ts`; never point them at Supabase. Feature migrations and source changes remain local until deployed.

## License

876 Projects is licensed under AGPL-3.0-only. See LICENSE.

Development commands, package ownership, and deployment settings are documented in [docs/development](docs/development/README.md).
