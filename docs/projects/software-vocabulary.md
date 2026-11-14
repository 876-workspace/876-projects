# Software vocabulary

This document is generated. Do not hand-edit it; edit
`sdk/src/software-vocabulary.ts` and regenerate with:

```bash
pnpm tsx scripts/generate-software-vocabulary.ts > docs/projects/software-vocabulary.md
```

Work terms (Project, Goal, Issue, Plan, Run and the rest) are in
[terminology.md](modern-work-vocabulary/terminology.md). A work term is never a
kind on the Software map.

## Families

| Family | Question | Kinds |
| --- | --- | --- |
| Product | What can someone do? | Application, Product Area, Software Feature, UI Surface |
| Architecture | What owns rules, data and code? | Subsystem, Code Module, Component |
| Runtime | What runs? | Service, Worker or Job |
| Contracts | What is promised to others? | API Resource, Data Model, External Integration, Package |
| Behaviour | What happens, and by which rules? | Workflow, Business Rule |

## Kinds

| Kind | Key | Definition | Not to be confused with |
| --- | --- | --- | --- |
| Application | `application` | A software product with its own users and runtime identity. | Project, Service |
| Product Area | `area` | A named part of an application that groups related capabilities for the people who use it. | Subsystem, Code Module, Domain |
| Subsystem | `subsystem` | A cohesive architectural responsibility with meaningful boundaries. | Product Area, Code Module, Service |
| Software Feature | `feature` | A durable capability the application provides to its users or systems. | Feature Issue, Product Area |
| Code Module | `module` | A stable code boundary with a coherent responsibility and its own imports and exports. | Product Area, Subsystem, Component, Package |
| Component | `component` | An implementation unit worth understanding independently. | Module |
| Service | `service` | A runtime boundary with its own process, interface, or failure boundary. | Application, Code Module |
| API Resource | `api-resource` | A stable resource exposed through an HTTP API or an SDK. | Service, Data Model |
| Data Model | `data-model` | A durable business or system concept represented by stored or exchanged data. | Database table |
| Workflow | `workflow` | A stateful or multi-step behavior involving actors and effects. | Run Step, Business Rule |
| Business Rule | `business-rule` | A policy or calculation the software applies, stated so that a non-developer can read it. | Workflow, Decision, Software Feature |
| Worker or Job | `worker` | A background or scheduled processing boundary. | Service |
| UI Surface | `ui-surface` | A meaningful screen or user flow in an application. | Component |
| External Integration | `integration` | A boundary with a third-party or separately managed system. | Service |
| Package | `package` | A reusable library or SDK that other applications import, with its own public surface. | Code Module, Application, Service |

## Relations

| Relation | Definition |
| --- | --- |
| `depends-on` | A cannot work without B. Use when no more specific relation fits. |
| `uses` | A imports or calls B inside the same process. |
| `calls` | A calls B across a runtime boundary, such as HTTP or a queue. |
| `exposes` | A publishes B as an interface others may rely on, such as a Service and its API Resources. |
| `consumes` | A is a client of an interface that B publishes, such as a Package and the Service it calls. |
| `owns-data` | A is the only writer of the Data Model B. |
| `reads-from` | A reads the Data Model B, which it does not own. |
| `writes-to` | A writes the Data Model B, which it does not own. |
| `integrates-with` | A exchanges data with the External Integration B. |
| `related` | A and B are connected in a way no other relation describes. Add a note that says how. |

## Words that are not terms

| Word | What it means here | Use instead |
| --- | --- | --- |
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

## Page modes

| Value | Meaning |
| --- | --- |
| `overview` | Orients a newcomer: what this is, who uses it, what it does. |
| `tutorial` | Teaches by doing one first task from start to finish. |
| `how-to` | Gets one known task done, step by step. |
| `reference` | States exact facts to look up: fields, parameters, values. |
| `explanation` | Explains how and why something works. |
| `runbook` | Says how to operate or recover something. |
| `architecture` | Explains the structure and the choices behind it. |

## Audiences

| Value | Meaning |
| --- | --- |
| `user` | Uses the product. |
| `developer` | Builds on it or changes it. |
| `operator` | Runs it in production. |
| `administrator` | Sets it up for an organization. |
| `internal` | The team that owns it. |

## Page statuses

| Value | Meaning |
| --- | --- |
| `stub` | The page exists and its source is mapped; nothing has been written. |
| `draft` | Written by an agent; not yet checked against merged code. |
| `verified` | Checked against the merged code it describes. |
| `stale` | The code it describes changed after it was last verified. |

## Confidence

| Value | Meaning |
| --- | --- |
| `observed` | Read directly from the code. |
| `inferred` | Concluded from indirect evidence; say what is unknown. |

## Rule statuses

| Value | Meaning |
| --- | --- |
| `specified` | A person stated or approved it. Name the Decision. |
| `observed` | Read from code; no person stated it. |
| `undefined` | The code makes a choice nobody decided. |

## Entity documentation depth

| Value | Meaning |
| --- | --- |
| `stub` | Mapped; no page has content. |
| `outline` | The overview is written; detail pages are missing or stubs. |
| `documented` | Every page the organization's depth requires exists and none is a stub or stale. |
