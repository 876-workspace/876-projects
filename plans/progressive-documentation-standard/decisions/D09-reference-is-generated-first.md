---
id: D09
status: accepted
date: 2026-11-13
---

# D09: Reference pages are generated first and written second; SDKs and data models get generators

## Context

The 876 ecosystem is mostly SDKs and services: capability SDKs (`@876/billing`, `@876/crm`, `@876/storage`, …), product SDKs (`@876/invoice`, `@876/console`) and the services behind them. Stripe's reference is uniform because it is produced from the API definition, not typed by hand.

`DOC_GENERATOR_NAMES` (`sdk/src/doc-generator-contracts.ts`) names nine generators: `error-catalog`, `mcp-tool-registry`, `openapi`, `typedoc`, `cli`, `config`, `schema`, `job-registry`, `storybook`. `collectReference` (`apps/api/src/modules/docs/docs.collectors.ts`) branches on `openapi` and `error-catalog` only. So SDK pages (`sdk-resource`, `sdk-method`) and `data-model` pages are written by hand today, field by field.

## Decision

- Add two generators to `docs_collect_reference`:
  - **`typedoc`**: input is the JSON TypeDoc prints for a package. It creates one `sdk-resource` page per exported resource (its object with every attribute and type) and one `sdk-method` page per method (signature, parameters, return type), with those fields filled and the rest left for the agent.
  - **`schema`**: input is a Prisma schema file, parsed by the client collector into models (name, fields with type, default, nullability, relations, indexes). It creates `data-model` pages. Other schema formats are follow-up Issues.
- With the definitions plan's `statistics` generator, five generators work: `openapi`, `error-catalog`, `typedoc`, `schema`, `statistics`.
- The server never reads a repository. The repository holds or produces each generator's input: TypeDoc JSON for SDKs, the schema file for models.
- A generated field is owned by the generator: a refresh overwrites it. A written field (`purpose`, `examples`, side effects) is owned by the agent and survives a refresh. The existing generated-section mechanism (`refreshGeneratedSections`, `DocsGeneratedSource`) is reused; no second ownership model.
- The reference standard for an SDK, as served to agents and shown in the generated vocabulary document: Package overview, quickstart, one object page per resource, one page per method, error pages (`guidance/documentation-standard.md` §8).

## To confirm before the child brief

That `collectReference` has no other generator branches, and how `refreshGeneratedSections` decides which sections it owns. Read `docs.collectors.ts` and `docs.generators.ts` in full.

## Why

An agent's effort belongs on what code cannot say: purpose, behaviour, rules, examples. Signatures and types cost tokens to copy and are wrong the moment the code changes.

## Rejected

- A TypeScript parser in the CLI: TypeDoc already exists and emits JSON; the generator name was reserved for it.
- Implementing all nine generators now: the other four (`cli`, `config`, `job-registry`, `storybook`) are filed as follow-up Issues; they are not what the 876 ecosystem is made of.

## Amendments

- 2026-11-13: corrected how generators work. The MCP client reads the repository file and builds a snapshot (`collectDocsSnapshot` and `DEFAULT_DOCS_COLLECTORS` in `mcp/src/docs-collectors.ts`); the server validates it against `docsCollectorSnapshotSchema` (`sdk/src/types/docs-collectors.ts`, a union on `collectorKey` with the two keys `876-error-registry` and `openapi`) and writes pages in `collectReference`. Each new generator is therefore three parts: a client collector that parses the file, a snapshot schema branch, and the server's page writer. Collector keys: `typedoc`, `schema`.
