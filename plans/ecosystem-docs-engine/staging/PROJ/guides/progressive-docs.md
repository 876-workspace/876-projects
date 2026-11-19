---
title: Progressive Docs
summary: How 876 Projects organizes, writes, validates, approves, and publishes Stripe-style Markdoc documentation anchored to the Software map.
layer: guides
kind: feature
sources:
  - apps/api/src/modules/docs/docs.catalog.ts
  - apps/api/src/modules/docs/docs.archive.ts
  - apps/api/src/modules/docs/docs.project-config.ts
  - src/features/docs/docs-layers.ts
  - sdk/src/docs-templates.ts
  - sdk/src/docs-rules.ts
  - sdk/src/docs-markdoc/schema.ts
replaces:
  - /root/projects/876-projects/docs/architecture/projects-progressive-documentation.md
---

# Progressive Docs

Progressive Docs describe software as it exists today so people and agents can understand every application without reading source code. Documentation grows incrementally alongside changes: every delivery documents the software entities it touched.

## In plain words

Every documentation page belongs to a real **Software Entity** on the project's Software map, such as an Application, Product Area, Service, API Resource, Data Model, Workflow, or Business Rule. Pages use validated Markdoc across four layers — **Guides**, **Reference**, **Internals**, and **Operations**. Generated collectors keep API, SDK, CLI, schema, configuration, job, and MCP references synchronized with code.

## How to use it

### Reading across the four layers

The Docs hub organizes each Project's products and doc sets into four reader layers controlled by the **Using it / How it's built** mode switch:

| Layer | Purpose | Doc sets | Visible in "Using it"? |
| --- | --- | --- | --- |
| **Guides** | Onboarding, task walkthroughs, features, and concepts | Overview, Get started, Guides, Knowledge base | Yes |
| **Reference** | Public API, SDK, CLI, and MCP contracts with 3-column continuous scrolling and sticky code panels | API reference, SDK reference, CLI reference, MCP tools | Yes |
| **Internals** | Internal entities, architecture, modules, rules, and decisions | For maintainers (`internals`) | Hidden in nav unless **How it's built** is active; linked from collapsed Under the hood summaries |
| **Operations** | Runbooks, configuration, metrics, and changelogs | Operations, Configuration, Metrics and reports, Changelog | Yes |

Every page also offers a **Why it is this way** panel (linking governing Decisions, supporting Plan documents, and recent changing Runs), a clean Markdown export for readers and AI agents, and a per-project AI discovery index.

### Writing and maintaining pages

- **Before changing code:** Query project context with your target paths to read existing pages and governing Decisions.
- **Check requirements:** Run documentation checks against changed paths to view open contract, behavior, or informational obligations and their owning Software Entities.
- **Write Markdoc pages:** Publish documentation units with allowlisted Markdoc tags. Write-time validation rejects unknown tags, raw HTML, forbidden URL schemes, secrets, and raw code paths inside reader prose.
- **Maintain and archive:** Maintainers with documentation maintenance permissions inspect System map, What changed, Undecided, and Coverage views and approve pending edits when approval is enabled. They can also archive, restore, or permanently delete obsolete pages. Archived pages disappear from reader navigation, search, Markdown export, and AI indexes.

## How it works

### Software map ownership

The Software map defines fifteen entity kinds across five families (product, architecture, runtime, contracts, and behavior). Work items (Projects, Goals, Issues, Plans) are never Software Entities. Cross-project relations can reference entities in another Project within the same organization. Any page whose source paths have no registered owning Software Entity is rejected at write time.

### Depth, gating, and approval preferences

| Preference | Options | Default | Effect |
| --- | --- | --- | --- |
| `docs.depth` | `basic`, `standard`, `extensive` | `standard` | Controls which documentation rules apply and which template fields are required |
| `docs.gate` | `off`, `contracts`, `all` | `off` | Controls whether open documentation obligations block successful Run completion |
| `docs.approval` | `off`, `on` | `off` | Holds agent-written updates in Maintain for human approval while readers see the last approved version |

### Requirement tiers

Changed paths map into three documentation tiers:

| Tier | Typical changes | How it resolves |
| --- | --- | --- |
| **Contract** | SDK exports, HTTP routes, data models, events, CLI commands, shared UI components, new application or package | Requires a fresh page; no-impact exemptions are rejected. Blocks completion when `docs.gate` is `contracts` or `all` |
| **Behavior** | Business rules, jobs, integrations, configuration, error codes, delivered Feature Issues | Requires a fresh page or an explicit recorded no-impact reason |
| **Informational** | Internal refactors and other source files | Never blocks completion |

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/docs" %}
Progressive Docs spans `apps/api/src/modules/docs/`, `sdk/src/docs-markdoc/`, `sdk/src/docs-templates.ts`, `sdk/src/docs-rules.ts`, `sdk/src/doc-generator-contracts.ts`, and the reader UI in `src/features/docs/`. See the Progressive Docs engine Internals page for Markdoc validation, all 9 reference generators, archive APIs, and Markdown / `llms.txt` serialization.

{% source path="apps/api/src/modules/docs/docs.catalog.ts" role="owner" /%}
{% source path="apps/api/src/modules/docs/docs.archive.ts" role="owner" /%}
{% source path="apps/api/src/modules/docs/docs.project-config.ts" role="owner" /%}
{% source path="src/features/docs/docs-layers.ts" symbol="DOCS_LAYER_DEFINITIONS" role="owner" /%}
{% source path="sdk/src/docs-markdoc/schema.ts" symbol="MARKDOC_TAG_NAMES" role="enforcer" /%}
{% /under-the-hood %}
