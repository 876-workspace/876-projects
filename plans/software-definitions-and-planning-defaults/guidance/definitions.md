# Definitions

This file pins every term this plan uses or changes. Text inside `text` fences is installed verbatim by workers. Everything else explains the fenced text and is not installed.

Three vocabularies exist. A term lives in exactly one of them (D01).

| Vocabulary | Answers | Home in code | Changed by this plan |
| ---------- | ------- | ------------ | -------------------- |
| Work | What are people and agents doing? | `sdk/src/vocabulary.ts` | No |
| Software | What is the application made of? | `sdk/src/software-vocabulary.ts` | Yes (§3) |
| Pages | Which documentation page describes it? | `sdk/src/docs-templates.ts` | Yes (§6) |

## 1. Work terms (unchanged, listed so the boundary is clear)

Project, Goal, Issue, Plan, Cycle, Run, Step, Execution, Brief, Report, Verification, Session, Decision. Definitions stay as generated in `docs/projects/modern-work-vocabulary/terminology.md`.

Two fixed consequences:

- A **Project** is the work on some software. It is never a kind on the Software map. One Project may document several Applications; one Application is documented in exactly one Project.
- A **Goal** is the milestone. A Goal, an Issue or a Plan never appears on the Software map. It links to the Software Entities it changes.

## 2. Words that are not terms

People use these words. None of them is a kind. Agents translate them as below and never store them. The three columns of each row are installed verbatim as `SOFTWARE_WORD_TRANSLATIONS` (`word`, `means`, `use`), in this order.

| Word | What it means here | Use instead |
| ---- | ------------------ | ----------- |
| System | The whole product, or one part of it | Application, or Subsystem |
| Process | A sequence the software runs; or a sequence people follow to deliver | Workflow (software); Run and Step (work) |
| Algorithm, engine, pipeline | A part with its own rules and data that features rely on | Subsystem that owns it, plus one Workflow for its steps and one Business Rule per formula |
| Milestone | A result with a date | Goal |
| Product, app | Something people use under one name | Application |
| Module | Four different things, see below | Code Module, or Product Area |
| Scope | Three different things, see below | never the bare word |
| Feature | A lasting capability; or a type of Issue | Software Feature; Feature Issue |
| Platform | The shared services under several products | the Services and Packages themselves |
| Capability SDK, product SDK | A typed client of one service; a typed client of one product host | Package, with a `consumes` relation to that Service or Application |
| Report | An account of what an Execution did; or a table of business numbers | Report (work); Analytics Report (page kind) |

### "Module" (D03)

| Meaning | Example | Term |
| ------- | ------- | ---- |
| A code boundary with imports and exports | `apps/api/src/modules/docs` | **Code Module** (Software kind `module`) |
| A switchable or sellable part of a product, declared in a catalog | Invoice's `invoices`, `quotes`, `payments`; Projects' own module switches | **Product Area** (Software kind `area`) with `attributes.moduleKey` |
| A coarse settings grouping | `INVOICE_MODULES` settings registry | not on the map |
| A documentation page about a Code Module | page kind `module` | Code Module page |

The stored keys `module` and `area` do not change. Only labels and definitions change.

### "Scope" (D08)

| Meaning | Term | Where it appears |
| ------- | ---- | ---------------- |
| Which records one call can reach: the caller's own, one organization's, or every organization's | **data scope** | endpoint page field `dataScope` |
| What a credential must be allowed to do | **permissions** | endpoint page field `permissions` |
| The level a setting applies at: organization, team, project, user | **preference scope** | preferences only |

Agent-facing text never uses "scope" without one of these three qualifiers. `scopePaths` on a Brief keeps its name; it is a field name, not prose.

## 3. Software kinds

Fifteen kinds in five families. A family is the question the kind answers. Families are derived from the kind and are not stored (D02).

| Family | Question | Kinds |
| ------ | -------- | ----- |
| `product` | What can someone do? | `application`, `area`, `feature`, `ui-surface` |
| `architecture` | What owns rules, data and code? | `subsystem`, `module`, `component` |
| `runtime` | What runs? | `service`, `worker` |
| `contracts` | What is promised to others? | `api-resource`, `data-model`, `integration`, `package` |
| `behaviour` | What happens, and by which rules? | `workflow`, `business-rule` |

"What was chosen, and why?" is not a family. It is answered by Decisions, which link to entities with the relation `governs`.

### 3.1 Family labels (install verbatim)

```text
product: Product | What can someone do?
architecture: Architecture | What owns rules, data and code?
runtime: Runtime | What runs?
contracts: Contracts | What is promised to others?
behaviour: Behaviour | What happens, and by which rules?
```

### 3.2 Kind text (install verbatim into `softwareVocabulary`)

Each block is one entry: `label.singular`, `label.plural`, `definition`, `agentDefinition`, `notToBeConfusedWith`. Entries not listed here keep their current text exactly (`component`, `data-model`, `worker`, `ui-surface`).

```text
kind: application
singular: Application
plural: Applications
definition: A software product with its own users and runtime identity.
agentDefinition: Use for one product that people or systems use under one name. A Project is the work on it and is never an Application. A repository, a folder or a deployable is not an Application by itself.
notToBeConfusedWith: Project, Service
```

```text
kind: area
singular: Product Area
plural: Product Areas
definition: A named part of an application that groups related capabilities for the people who use it.
agentDefinition: When the application declares product modules in a catalog (parts an organization can switch on or buy, such as Invoices or Payments), each one is a Product Area and its catalog key is recorded as moduleKey; create no other areas for that application. Without a catalog, use navigation and product behavior as evidence; folder names alone are insufficient.
notToBeConfusedWith: Subsystem, Code Module, Domain
```

```text
kind: subsystem
singular: Subsystem
plural: Subsystems
definition: A cohesive architectural responsibility with meaningful boundaries.
agentDefinition: Require evidence of owned rules or data and stable interfaces or dependencies. An algorithm, engine or pipeline that several features rely on is a Subsystem; the features that show its results stay separate entities.
notToBeConfusedWith: Product Area, Code Module, Service
```

```text
kind: feature
singular: Software Feature
plural: Software Features
definition: A durable capability the application provides to its users or systems.
agentDefinition: Name it as something a user or system can do, such as Create an invoice. A Software Feature describes lasting application capability. It is not a Feature Issue or an implementation task.
notToBeConfusedWith: Feature Issue, Product Area
```

```text
kind: module
singular: Code Module
plural: Code Modules
definition: A stable code boundary with a coherent responsibility and its own imports and exports.
agentDefinition: Use only for code organization worth understanding by itself, not every folder or source file. A product module that an organization switches on is a Product Area, never a Code Module. Never use Code Module because no other kind fits.
notToBeConfusedWith: Product Area, Subsystem, Component, Package
```

```text
kind: service
singular: Service
plural: Services
definition: A runtime boundary with its own process, interface, or failure boundary.
agentDefinition: Use for a unit that is deployed and fails on its own; an in-process helper is not a Service. A Service belongs to the Application or Subsystem it runs. When an Application is one deployable, record the Application only.
notToBeConfusedWith: Application, Code Module
```

```text
kind: api-resource
singular: API Resource
plural: API Resources
definition: A stable resource exposed through an HTTP API or an SDK.
agentDefinition: Preserve exact operations, schemas, errors, owners, and consumers in technical reference. A resource of an SDK is an API Resource of its Package.
notToBeConfusedWith: Service, Data Model
```

```text
kind: workflow
singular: Workflow
plural: Workflows
definition: A stateful or multi-step behavior involving actors and effects.
agentDefinition: Document states, transitions, guards, side effects, and failure paths when evidence exists. The sequence an algorithm or pipeline follows is a Workflow of the Subsystem that owns it.
notToBeConfusedWith: Run Step, Business Rule
```

```text
kind: business-rule
singular: Business Rule
plural: Business Rules
definition: A policy or calculation the software applies, stated so that a non-developer can read it.
agentDefinition: One entity per rule that people could have decided differently, such as how a late fee is calculated or how a feed is ranked. Record whether a person specified it, and link the Decision that did with the relation governs. A check that only guards a type or a format is not a Business Rule.
notToBeConfusedWith: Workflow, Decision, Software Feature
```

```text
kind: integration
singular: External Integration
plural: External Integrations
definition: A boundary with a third-party or separately managed system.
agentDefinition: Document purpose, authentication, data crossing the boundary, failure behavior, and ownership from evidence. Software documented in another Project of the same organization is not copied as an Integration: relate to its entity there.
notToBeConfusedWith: Service
```

```text
kind: package
singular: Package
plural: Packages
definition: A reusable library or SDK that other applications import, with its own public surface.
agentDefinition: Use for a package other code imports through its exports, such as an SDK or shared UI kit. Document its public surface as sdk-resource and sdk-method pages. When it is the typed client of one Service or one Application, record that with a consumes relation. A folder that only one application imports internally is a Code Module.
notToBeConfusedWith: Code Module, Application, Service
```

### 3.3 The vocabulary block (install verbatim; replaces the text `softwareVocabularyBlock()` returns around the kind list)

The kind list in the middle is still generated from `softwareVocabulary` in `SOFTWARE_ENTITY_KINDS` order.

```text
## Progressive software understanding

Software Entities describe what the application is. Goals describe observable results pursued through related Issues; Issues describe coherent changes; Plans describe intended work; Runs are implementation attempts; Steps divide Runs; Executions record agent participation; Reports record what Executions did; Verification records evidence; Cycles describe when work is scheduled.

Break software down with five questions. What can someone do: Application, Product Area, Software Feature, UI Surface. What owns rules, data and code: Subsystem, Code Module, Component. What runs: Service, Worker or Job. What is promised to others: API Resource, Data Model, External Integration, Package. What happens, and by which rules: Workflow, Business Rule. Why it is this way is a Decision linked to the entity it governs.
```

```text
Rules
1. Interpret the software as it exists. Do not impose a preferred architecture.
2. Search existing Software Entities before creating one and reuse the same durable concept.
3. Create entities for durable product or architectural concepts, not every file, folder, class, component, Issue, Goal, or implementation task.
4. Use behavior and multiple sources of evidence. Folder names alone do not prove an architectural boundary.
5. Create the smallest useful stub for a new durable concept. Enrich it only with reliable evidence discovered during relevant work.
6. Do not scan unrelated repository areas during ordinary implementation. A whole-application baseline is separate explicit work.
7. Keep uncertainty explicit. Inferred knowledge is never confirmed without verification.
8. Qualify Software Feature when a Feature Issue could be confused with the durable application capability.
9. Reconcile only the durable entities, relationships, source bindings, and documentation changed by the work.
10. Explain clearly for people and preserve exact technical truth for engineers.
11. A Project, Goal, Issue or Plan is work and is never a Software Entity. Link work to the entities it changes.
12. Module means Code Module. A product module declared in a catalog is a Product Area.
13. Software that several Applications use is documented once, where it is owned. Relate to it; do not copy it.
```

## 4. Choosing a kind

Ask in this order and stop at the first yes.

| # | Question | Kind |
| - | -------- | ---- |
| 1 | Is it the product itself, with its own users and name? | Application |
| 2 | Is it a part of the product an organization switches on, buys or sees as a section? | Product Area |
| 3 | Can a user or another system do it? | Software Feature |
| 4 | Is it a screen or a flow of screens? | UI Surface |
| 5 | Is it a policy or calculation someone could have decided differently? | Business Rule |
| 6 | Is it a sequence of steps with states, side effects and failure paths? | Workflow |
| 7 | Is it deployed and does it fail on its own? | Service |
| 8 | Does it run in the background on a trigger or schedule? | Worker or Job |
| 9 | Is it a resource other code calls through HTTP or an SDK? | API Resource |
| 10 | Is it stored or exchanged data that other code relies on? | Data Model |
| 11 | Is it a system someone else manages? | External Integration |
| 12 | Is it a library other applications import? | Package |
| 13 | Does it own rules or data behind a stable interface, and do several features rely on it? | Subsystem |
| 14 | Is it a code boundary worth understanding alone? | Code Module |
| 15 | Is it one implementation unit worth understanding alone? | Component |

If nothing is yes, it is not an entity. Add what you learned to the page of the entity that owns the code.

## 5. Relations (install verbatim as the description of each relation type)

```text
depends-on: A cannot work without B. Use when no more specific relation fits.
uses: A imports or calls B inside the same process.
calls: A calls B across a runtime boundary, such as HTTP or a queue.
exposes: A publishes B as an interface others may rely on, such as a Service and its API Resources.
consumes: A is a client of an interface that B publishes, such as a Package and the Service it calls.
owns-data: A is the only writer of the Data Model B.
reads-from: A reads the Data Model B, which it does not own.
writes-to: A writes the Data Model B, which it does not own.
integrates-with: A exchanges data with the External Integration B.
related: A and B are connected in a way no other relation describes. Add a note that says how.
```

Direction is always from A to B as written. The `to` entity may be in another Project of the same organization (D07).

Heading line that precedes the relation list in the vocabulary block (install verbatim):

```text
Relations between entities, read from A to B
```

## 6. Pages and the entities they describe (D04)

A page kind describes one entity kind. Publishing a page creates an entity only where this table says "creates". Otherwise the page attaches to the entity that owns its source paths, or to the entity of its container.

| Page kind | Entity kind, profile | Creates an entity when none owns the source |
| --------- | -------------------- | ------------------------------------------- |
| `feature` | `feature`, `product-feature` | yes |
| `workflow` | `workflow`, `workflow` | yes |
| `business-rule` | `business-rule`, `business-rule` | yes |
| `endpoint` | `api-resource`, `http-api` | yes |
| `sdk-resource` | `api-resource`, `sdk-library` | yes |
| `sdk-method` | the entity of its `sdk-resource` page | no |
| `data-model` | `data-model`, `data-model` | yes |
| `job` | `worker`, `worker-job` | yes |
| `integration` | `integration`, `generic` | yes |
| `module` | `module`, `generic` | yes |
| `component` | `component`, `generic` | only in a `ui-kit` container |
| `overview`, `architecture` | the container's entity | no |
| `event`, `cli-command`, `config`, `error`, `symbol`, `concept`, `how-to`, `decision` | the owning or container entity | no |
| `metric`, `analytics-report` (new, D09) | the owning Service or Subsystem | no |

When a page attaches and neither an owner nor a container entity exists, publishing fails with the error in `guidance/docs.md` §3. It never creates a Code Module as a fallback.

## 7. Top of the map

| Repository shape | Entities |
| ---------------- | -------- |
| One deployable application | one Application |
| One product with several deployables | one Application; each deployable is a Service under it |
| Several products in one repository | one Application per product; shared services are Services under the Subsystem or Application that owns them |
| A library only | one Package |

Seeding uses one table for both seeding tools (D05):

| Detected container | Entity kind, profile |
| ------------------ | -------------------- |
| `web-app`, `mobile-desktop` | `application`, `product-feature` |
| `cli` | `application`, `cli` |
| `game-engine`, `embedded` | `application`, `generic` |
| `service-api` | `service`, `http-api` |
| `library-sdk`, `ui-kit` | `package`, `sdk-library` |
| `data-pipeline` | `workflow`, `workflow` |
| `infrastructure` | skipped |

## 8. Worked examples

### A social application with a ranking algorithm

```
Application: Social app
├─ Product Area: Feed
│  ├─ Software Feature: Home feed            depends-on → Feed ranking
│  ├─ Software Feature: Following feed
│  └─ UI Surface: Feed screen
├─ Subsystem: Feed ranking                   the "algorithm"
│  ├─ Workflow: Build a feed                 candidates → filter → score → rerank → serve
│  ├─ Business Rule: Score formula
│  ├─ Business Rule: Recency decay
│  ├─ Business Rule: Diversity cap
│  ├─ Business Rule: Blocked and muted accounts are excluded
│  ├─ Data Model: Engagement signal          owns-data
│  ├─ Worker: Signal aggregation
│  └─ API Resource: feed                     exposes
└─ Subsystem: Moderation                     Feed ranking reads-from its verdicts
```

The algorithm becomes a Service only when it is deployed on its own. It gets its own Project only when a separate team runs it with its own backlog; it is then an Application in that Project, and the social app relates to it across Projects.

### 876 Invoice after the monorepo plan `product-sdks-and-operator-scope`

Rechecked against the merged monorepo default branch on 2026-11-14 (D13–D15): Invoice's Product Areas cover `BILLING_RUNTIME_MODULE_KEYS` plus the manifest's `requests` module, with catalog labels and descriptions. The coarser `INVOICE_MODULES` settings list alone does not define the areas. Billing owns its metric and report definitions; reports identify that owner through the registry's `app`. Platform and Console own their own metric registries. Invoice's manifest composes references to Billing and Platform without copying their definitions.

```
Project INV
└─ Application: 876 Invoice                  app slug 876-invoice
   ├─ Product Area: Invoices                 moduleKey invoices
   │  └─ Software Feature: Create an invoice
   ├─ Product Area: Quotes                   moduleKey quotes
   ├─ Product Area: Payments                 moduleKey payments
   ├─ … one per runtime module key
   ├─ Service: Invoice host                  apps/invoice
   └─ Package: @876/invoice                  consumes → Invoice host (product SDK)

Project that owns Billing
└─ Subsystem: Billing
   ├─ Service: billing-api
   ├─ Package: @876/billing                  consumes → billing-api (capability SDK)
   ├─ API Resource: invoices                 data scope: one organization, or every organization for an operator
   └─ metric and analytics-report pages      generated from the registries
```

Invoice's features relate to Billing's API Resources across Projects. Nothing about Billing is copied into INV.
