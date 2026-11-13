# Docs: agent-facing text

Text inside `text` fences is installed verbatim.

## 1. Guide `projects/progressive-docs` (`sdk/src/guidance/seed.ts`)

changeSummary: `Break software down with five questions; say where the reasons come from`

### 1.1 Replace the whole section `## How to break software down` with

```text
## How to break software down

Pages hang on the Software map, which is also the Docs navigation. Ask five questions; each gives one layer.

- **What can someone do?** Application (the product), Product Area (a part an organization switches on or sees as a section, such as Invoicing), Software Feature (something a user or system can do, such as "Create an invoice"), UI Surface.
- **What owns rules, data and code?** Subsystem (owns rules or data behind a stable interface, such as Payments or a ranking algorithm), Code Module, Component.
- **What runs?** Service (deployed and fails on its own), Worker or Job.
- **What is promised to others?** API Resource (endpoint, sdk-resource and sdk-method pages), Data Model, External Integration, Package, events and CLI commands.
- **What happens, and by which rules?** Workflow (the steps, in order, with failure paths) and Business Rule (a policy or calculation, such as how late fees are calculated).

An algorithm is a Subsystem with one Workflow page for its steps and one Business Rule page for each formula. The features that show its results are separate.

Mark each Business Rule `specified` when a person stated it, `observed` when you only read it from code, `undefined` when the code makes a choice nobody decided. A `specified` rule names the Decision that stated it. List each undecided choice under open questions.

Module means a code boundary. A product module that the application declares in a catalog is a Product Area; pass the catalog to `docs_init` and do not invent other areas.

Document capabilities and contracts, not files. One page per source file is wrong. A function gets its own page only when it is public API. A Project, Goal, Issue or Plan is work and never gets a page on the Software map.
```

### 1.2 Insert a new section directly before `## Who writes what`

```text
## Where the reasons come from

A reader should be able to ask why the software is the way it is. Three records answer that, and you link them instead of retelling them.

- **Decisions.** Link each Decision to the entity it governs with `decision_references_update` (relation `governs`). The page then shows it. When a Decision is superseded, its pages are marked stale.
- **Reports.** Your Execution Report has a section "How it works now". Write it for someone who will not read the code. `phase_docs_draft` gives it back to whoever writes the feature, workflow and subsystem pages.
- **Research.** A Decision cites the research file it relies on. Do not copy research into a page; the page shows it as background through the Decision.
```

### 1.3 In the section `## Who writes what`, replace the Orchestrator bullet with

```text
- **Orchestrator**: pages that span workers (features, workflows, subsystems, overviews), Decisions that change documented behaviour and their links to the entities they govern, a concept page for each term the delivery defines, and a how-to page for each manual check that will be repeated. It checks the phase's paths with `docs_check` before ending the phase.
```

### 1.4 In the section `## Starting a project`, append

```text
When the application declares product modules in a catalog, pass them to `docs_init` as `modules`; each becomes a Product Area.
```

## 2. Templates (`sdk/src/docs-templates.ts`)

### 2.1 `endpoint`: replace the field `scopes: 'string[]'` with two fields

```text
permissions: string[] | What the credential must be allowed to do, by exact permission or role name. Empty when the route is public.
dataScope: string | Which records one call can reach: the caller's own, one organization's, or every organization's. Name who may use the widest reach.
```

The section list of `endpoint` is unchanged.

### 2.2 New template `metric` (reference; style: "Stripe Sigma / metric catalog")

```text
key: string | The metric's stable key, as code and dashboards name it.
owner: string | The service or subsystem that defines and computes it.
category: string | The grouping it is listed under.
unit: string | count, percentage, duration or money; for money, the currency rule.
dataScope: string | Whether it can be computed for one organization, across every organization, or both.
definition: string | What it counts or measures, in one plain sentence, including what is excluded.
source: string | The path or path#symbol that defines it.
```

Sections: `Definition`, `How it is computed`, `Where it is shown`.
Purpose: `A reader knows exactly what the number means and who computes it.`

### 2.3 New template `analytics-report` (reference; style: "report catalog")

```text
key: string | The report's stable key.
owner: string | The service or subsystem that defines and runs it.
category: string | The grouping it is listed under.
dataScope: string | Whether it can be run for one organization, across every organization, or both.
columns: {name,type,description}[] | Every column in order.
filters: {name,type,description}[] | Every filter a caller may pass.
definition: string | What the report answers, in one plain sentence.
source: string | The path or path#symbol that defines it.
```

Sections: `What it answers`, `Columns`, `Filters`.
Purpose: `A reader knows what the report shows and can read every column.`

## 3. Errors (`apps/api/src/http/errors.ts`)

```text
code: projects/docs-unit-owner-not-found
status: 422
message: No Software Entity owns this page's source paths. Run docs_init for the repository, or create the owning entity with software_entity_upsert, then publish again.
```

```text
code: projects/software-relation-forbidden
status: 403
message: You cannot read the Project that owns the target entity.
```

## 4. Docs rules (`sdk/src/docs-rules.ts`)

Rule `http-route`, field `requires`:

```text
Publish an endpoint page for each route you added or changed: method, path, auth, permissions and data scope, parameters, request and response schemas, errors, side effects and an example.
```

New rule `statistics` (tier `behaviour`, kind `metric`, label `Metric or analytics report`), placed after `event`:

```text
Refresh the generated metric and analytics-report pages with docs_collect_reference (generator statistics), or record a specific no-impact reason.
```

Its path patterns: `/(?:^|\/)(?:metrics|reports|statistics)\/.+\.[cm]?[jt]sx?$/` and `/(?:^|\/)statistics\.[cm]?[jt]s$/`.

## 5. Tool and parameter text

`docs_init` (`DOCS_TOOL_TEXT.docsInit`), new parameter `names[].modules`:

```text
Product modules the application declares in a catalog: parts an organization can switch on or buy. Each becomes a Product Area. Pass key, label and, when the catalog has one, description. Omit when the application declares none.
```

`software_entity_upsert` relation input, new parameter `toProject`:

```text
Project ID or key that owns the target entity, when it is not this Project. You must be able to read that Project.
```

`docs_collect_reference`, new generator value `statistics`, parameter description:

```text
statistics: metrics and analytics reports from a registry export. Pass the JSON the repository's export script prints: { metrics: [...], reports: [...] }.
```

## 6. Docs reader labels (`src/features/docs`)

```text
Why it is this way
Decisions
Background
Changed by
How it works now
No decision is linked to this page yet.
In another project
```
