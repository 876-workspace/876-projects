# 876 Projects

876 Projects is a free, open-source project and issue tracker for teams that
work alongside AI coding agents. It holds projects, issues, goals, cycles, plans
and documentation, records what each agent session did, and shows that work next
to the project it belongs to.

It runs as one self-hosted application. Nothing in this repository requires a
hosted account, and every feature is available to every installation: there is
no paid edition and no feature gate.

## What it does

- **Projects and issues** — projects, issues with acceptance criteria and
  lifecycle status, labels, custom fields, comments, reactions, attachments,
  dependencies and development links.
- **Goals and cycles** — measurable outcomes that group issues, and timeboxes
  that schedule them.
- **Planning** — plans with phases, briefs, decisions and execution reports;
  runbooks, run tasks and a reconciliation view.
- **Delivery** — runs, agent sessions, execution reports, releases and change
  tours, with the evidence each delivery left behind.
- **Documentation** — source-anchored documentation units, Markdoc rendering,
  reference pages generated from contracts, and an `llms.txt` surface.
- **Software understanding** — a catalogue of the software a project owns, with
  vocabulary, glossary and generated inventories.
- **Customers and portal** — customers, engagements, requests, change control,
  agreements, deliverables, documents, handover and a scoped client portal.
- **Delivery library** — a catalogue of delivery patterns, pricing and starters
  that a project can select from.
- **Time and finance** — time entries and calendars, plus draft invoicing that
  works with no external billing service.
- **Agents** — harness sessions, capture, delegation, guidance and a fleet view
  of the machines and accounts agents run on.
- **Reviews, triage and daily review** — review findings, escaped-secret
  checks, triage queues and a personal daily summary.
- **Teams, members and access** — organizations, members, teams, roles and
  scoped API credentials.

## Repository layout

| Surface    | Path           | What it is                                      |
| ---------- | -------------- | ----------------------------------------------- |
| Web app    | `src/`         | Next.js application                             |
| API        | `apps/api/src` | Express and Prisma service                      |
| SDK        | `sdk/`         | Typed `@876/projects` client and wire contracts |
| MCP server | `mcp/`         | MCP server for agent harnesses                  |
| Agent CLI  | `cli/`         | `eight76` command                               |
| Tests      | `tests/`       | Playwright and cross-surface suites             |

## Requirements

- Node.js 22.13 or newer
- pnpm 11.3.0 (`corepack enable` picks up the pinned version)
- PostgreSQL 18, the version CI runs

## Run it locally

```sh
corepack enable
pnpm install --frozen-lockfile

cp .env.example .env
cp apps/api/.env.example apps/api/.env
```

Fill in `apps/api/.env`:

- `PROJECTS_DATABASE_URL` — pooled connection string used by the running API.
- `PROJECTS_DIRECT_DATABASE_URL` — direct connection string used by migrations.
- `LOCAL_AUTH_SECRET` — at least 32 random bytes.
- `LOCAL_SERVICE_KEY` — at least 32 random bytes; copy the same value into
  `LOCAL_SERVICE_KEY` in `.env`.
- `LOCAL_STORAGE_DIR` — an absolute, writable directory for local uploads.

Then create the schema, seed an administrator and start both processes:

```sh
pnpm generate
pnpm db:migrate:deploy
LOCAL_ADMIN_EMAIL=admin@example.org LOCAL_ADMIN_PASSWORD='choose-one' pnpm local:seed-admin
pnpm dev
```

The web app listens on <http://localhost:3008> and the API on
<http://localhost:4030>. `pnpm dev` runs both; `pnpm dev:web` and `pnpm dev:api`
run them separately.

## Configuration

Every capability is selected by configuration, and each selector defaults to a
local implementation that needs no external service:

| Capability    | Selector                | Local default                                  |
| ------------- | ----------------------- | ---------------------------------------------- |
| Identity      | `IDENTITY_PROVIDER`     | Password accounts, or OIDC when configured     |
| Entitlements  | `ENTITLEMENTS_PROVIDER` | Standard unlocked profile                      |
| Feature flags | `FLAGS_PROVIDER`        | Local flag store                               |
| Storage       | `STORAGE_PROVIDER`      | Local disk, or any S3-compatible bucket (`s3`) |
| Billing       | `BILLING_PROVIDER`      | Local draft invoices; no upstream service      |
| Work          | `WORK_PROVIDER`         | Local work records                             |
| Time          | `TIME_PROVIDER`         | Local calendars and time entries               |

`AUTH_PROVIDER` chooses `local` password sign-in or `oidc` with any OpenID
Connect provider (`OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`).
Set `STORAGE_PROVIDER=s3` plus `S3_BUCKET` and credentials to keep uploads in an
S3-compatible bucket instead of disk.

An installation can also load additional provider implementations at startup.
A provider package registers the capabilities it supplies, is selected with the
same environment selectors, and fails startup when it is selected but missing
or misconfigured. The contracts it implements live in `sdk/src/types/providers.ts`.

## Agent surfaces

Agents reach the same API through three clients:

- **MCP server** — `pnpm dev:mcp` starts it; `@876/projects-mcp` ships the
  `876-projects-mcp`, `876-projects-capture` and `876-projects-doctor` binaries.
  Point `PROJECTS_API_URL` at the installation and authenticate with
  `LOCAL_SERVICE_KEY` or a saved login.
- **CLI** — `eight76 login`, `eight76 setup`, `eight76 doctor` and the plan,
  delegation and session commands. Credentials live in
  `~/.config/876/credentials.json` with mode `0600`.
- **SDK** — `@876/projects` exposes the typed client and the wire contracts the
  web app, CLI and MCP server all use.

## Development

```sh
pnpm test           # web test suite
pnpm test:api       # API test suite
pnpm typecheck      # typecheck every product package
pnpm lint           # ESLint
pnpm format:check   # Prettier
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow, and
[SECURITY.md](SECURITY.md) for how to report a vulnerability.

## License

876 Projects is licensed under AGPL-3.0-only. See [LICENSE](LICENSE).
