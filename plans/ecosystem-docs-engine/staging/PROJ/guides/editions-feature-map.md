---
title: Edition feature map
summary: Which capabilities are shared across editions, Community-only, or Cloud-only, and how each gate is enforced.
layer: guides
kind: feature
sources:
  - sdk/src/product/editions.ts
  - sdk/src/delivery-capabilities.ts
  - apps/api/src/configuration/providers.ts
replaces:
  - /root/projects/876-projects/docs/architecture/editions-feature-map.md
---

# Edition feature map

876 Projects ships in two editions built from one canonical Community codebase. **Projects Community** (`community`) is the public self-hosted edition, and **Projects Cloud** (`hosted`) is 876's hosted distribution composed from a pinned Community commit plus private hosted extensions.

## In plain words

Every shared capability lives in the Community codebase so Cloud never forks or copies core features. Cloud-only features are gated at the API by a commercial module key, a runtime capability flag, or a hosted provider selector — never by hiding UI elements alone. Community-only features cover self-hosted local identity, OIDC sign-in, local disk storage, and container packaging.

## How to use it

Consult this map whenever placing a feature into an edition, adding a gate, or verifying what Community and Cloud include. If a capability does not appear in the catalog below, it lacks an edition decision and requires an explicit product decision before gating.

## How it works

Cloud-only features use one of three enforcement gates:

1. **Module gate:** A Cloud commercial module key enabled only through the hosted extension entry.
2. **Capability gate:** A runtime capability reported as `false` by Community's local provider and `true` by Cloud's hosted provider (`transcriptUpload`, `remoteContinue`, `cloudRunners`, and `modelGuidance`, plus the nullable `traceRetentionDays` retention limit).
3. **Provider gate:** A hosted provider selector (`876`) implemented only in the hosted build.

## Rules

### Shared features (Community and Cloud)

| Feature key | Gate | Summary |
| --- | --- | --- |
| `work-tracking` | None | Projects, Issues, Teams, Goals, Cycles, Calendar, Initiatives, Triage, and Custom Data |
| `delivery` | Module `delivery` | Plans, Runs, Briefs, Executions, Reports, Decisions, delegation, and the agent daemon |
| `guidance` | None | Versioned server guidance with scopes, locks, canary, and stable releases |
| `harness-guidance` | None | Guidance targeted at a harness (`harness-guide`), including the Codex goal block |
| `preferences` | None | Typed organization, team, project, and personal settings |
| `documentation` | Module `documentation` | Progressive Docs |
| `reports` | Module `reports` | Non-financial reports |
| `automation` | Module `automation` | Workflow automation and notifications |
| `integrations` | Module `integrations` | GitHub and external integrations |
| `local-resume` | None | Resuming a session locally from runtime-binding metadata on the same machine |
| `plan-documents` | Module `delivery` | Runbook, guidance, research, verification, and reference files stored with a Plan |
| `planning-completeness-check` | None | Optional check for missing sections in Plans and Briefs controlled by preferences |
| `execution-rules` | Module `delivery` | Per-project rules for allowed providers, data treatments, harness families, and reviewers by path |
| `cross-project-software-relations` | Module `documentation` | Software relations pointing to an entity in another Project of the same organization |
| `statistics-reference` | Module `documentation` | Generated metric and analytics-report pages from a registry export |
| `docs-why-panel` | Module `documentation` | Decisions, background, and changing Runs shown for a documented entity |
| `docs-catalog` | Module `documentation` | Docs hub listing Projects, products, doc sets, and generated references |
| `docs-approval` | Module `documentation` | Optional approval gate where written pages wait for a documentation maintainer |
| `docs-depth-and-gate` | Module `documentation` | Preferences controlling documentation depth and whether missing docs block completion |
| `docs-generators` | Module `documentation` | Generated reference pages for OpenAPI, error catalogs, TypeDoc, schema, statistics, and MCP tools |
| `docs-gaps` | Module `documentation` | Computed documentation gaps and documentation Briefs for entities and Projects |
| `docs-system-views` | Module `documentation` | Generated System map, What changed, Undecided, and Coverage views |
| `mcp-tool-reference` | Module `documentation` | Generated MCP tools documentation set from the server registry |
| `release-units` | None | Deployable software release units tied to a Project, repository, tag prefix, and software entity |
| `releases` | None | Versioned releases with readiness checks, bill of materials, comparison, and shipped feeds |
| `change-entries` | None | Change entries parsed from commits, pull requests, or changesets linked to Releases |
| `deployments` | None | Environment deployments, pre-deploy checks, production promotion, and rollback tracking |
| `release-notes` | None | Internal, customer, and public release notes, approval, upgrade notes, and opt-in public changelogs |
| `shared-rule-applicability` | None | Targeted shared rules filtered by repository, language, framework, hosting, and delivery metadata |
| `guidance-sync` | None | Local rule sync, diff, check, lock file, and standards compliance reporting |

### Cloud-only features

| Feature key | Gate | Summary |
| --- | --- | --- |
| `model-guidance` | Capability `modelGuidance` | Model and model-family targeted guidance managed in Console |
| `transcript-upload` | Capability `transcriptUpload` | Uploading agent session transcripts |
| `remote-continue` | Capability `remoteContinue` | Continuing a session from the web through the daemon command channel |
| `cloud-runners` | Capability `cloudRunners` | Agents running on 876 infrastructure |
| `time-tracking` | Module `time-tracking` | Time entries and timesheets |
| `project-finance` | Module `project-finance` | Budgets, rates, project billing, and budget variance |
| `client-portal` | Module `client-portal` | Client grants and external portal surface |
| `console-administration` | Provider `identity=876` | Console app administration, including Server Guidance |
| `managed-provider-tokens` | Provider `identity=876` | Managed provider tokens for hosted deployments and integrations |
| `console-links` | Provider `identity=876` | Console links from each app record to its Releases page in Projects Cloud |
| `labs` | Hosted guidance source | Opt-in announcements delivered through the guidance sources slot |

### Community-only features

| Feature key | Gate | Summary |
| --- | --- | --- |
| `local-identity` | Provider `identity=local` | Built-in users and password sign-in for self-hosting |
| `oidc-sign-in` | Provider `identity=local` with OIDC settings | Sign-in through an external OpenID Connect provider |
| `disk-storage` | Provider `storage=local` | File storage on the server's local disk |
| `self-host-packaging` | None | Docker images and Compose stack |

{% under-the-hood title="Under the hood" targetEntity="module:sdk/product/editions" %}
The canonical programmatic catalog is `EDITION_FEATURES` in `sdk/src/product/editions.ts`, paired with `runtimeCapabilitiesSchema` in `sdk/src/delivery-capabilities.ts` and provider resolution in `apps/api/src/configuration/providers.ts`. Legacy Community routers for `time-tracking`, `project-finance`, and `client-portal` remain in the Community API alongside Cloud's hosted extension implementations in `packages/projects-time`, `packages/projects-finance`, and `packages/projects-portal`.

{% source path="sdk/src/product/editions.ts" symbol="EDITION_FEATURES" role="owner" /%}
{% source path="sdk/src/delivery-capabilities.ts" symbol="runtimeCapabilitiesSchema" role="owner" /%}
{% source path="apps/api/src/configuration/providers.ts" role="enforcer" /%}
{% decision id="ADR-035" plan="projects-editions" status="accepted" summary="Single canonical edition catalog in SDK and API-enforced edition gates" /%}
{% /under-the-hood %}
