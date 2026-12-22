Target: software overview page of `apps/api` (create it, or update it if the documentation check finds one).
Unit key: `overview:apps/api/overview`. Kind: `overview`.
Summary: The Express service that owns 876 Projects business rules, authorization and persistence.

# Projects API

## In plain words

`@876/projects-api` is the service behind 876 Projects. It owns the business rules, authorization, persistence and provider integrations. The web app and the MCP server are adapters over it.

## Who uses it

The web app, the command line tool, the MCP server and other clients of the SDK.

## What it does

- Tracks Runs, Briefs, Plans, Decisions and worker Executions, and finalizes a Run after its pull request merges.
- Imports plan folders.
- Keeps agent sessions alive while they call, ends silent ones and serves the live view.
- Keeps the fleet's machines, accounts and usage readings.

## What it is made of

These are the modules under `apps/api/src/modules/` that handle agent work. It is not a full list.

| Module                         | Role                                                                   |
| ------------------------------ | ---------------------------------------------------------------------- |
| `delivery`                     | Runs, Briefs, finalize, plan import, step progress, machines and usage |
| `agent-sessions`               | Sessions, their lifetime and the live view                             |
| `runtime`                      | Records activity on an Execution                                       |
| `issues` and `issue-claims`    | Issues and who is working on them                                      |
| `development-links`            | Pull request events that move Run steps                                |
| `plans` and `reviews`          | Plans, superseding and imported reviews                                |
| `execution-requests`           | Waiting work and the account it runs on                                |
| `tenants` and `work-structure` | Organization setup and preset custom fields                            |

## What it depends on

`@876/projects` for contracts. Identity comes from Core and money from Billing, each consumed through a typed client.

## Sources

- `apps/api/package.json`
- `apps/api/src/modules/`
