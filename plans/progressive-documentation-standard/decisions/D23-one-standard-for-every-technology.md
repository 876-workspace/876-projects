---
id: D23
status: accepted
date: 2026-11-13
---

# D23: The standard is the same for every technology; only the interface pages differ

## Context

The owner: a full-stack Next.js application has a front end and API routes to document; "but what if it's one of those low-level systems in C or assembly?" The concern is that the standard becomes convoluted, or only fits web applications.

`DOCS_PROJECT_TYPES` (`sdk/src/docs-templates.ts`) already has ten container types: `web-app`, `service-api`, `library-sdk`, `ui-kit`, `cli`, `mobile-desktop`, `game-engine`, `data-pipeline`, `infrastructure`, `embedded`. Docs rules can be limited to container types (`containerTypes` on `DocsRule`). The page kind `symbol` (a function or type: signature, parameters, returns, throws, example) exists for code that is not an HTTP API or an object-style SDK.

## Decision

- Features, Business Rules, Workflows, Subsystems, Data Models and overviews are documented the same way in every technology. A firmware feature ("Enter low-power mode") passes the same three tests as "Create an invoice" (D03).
- Only the **interface** differs, and it is chosen by container type:

| Container type | Interface pages |
| -------------- | --------------- |
| `web-app`, `mobile-desktop` | `ui-surface`; `endpoint` for its own routes |
| `service-api` | `endpoint`, `event` |
| `library-sdk` with resources and methods | `sdk-resource`, `sdk-method` |
| `library-sdk` with plain functions (C headers, utility libraries) | `symbol`, one page per public function or type |
| `ui-kit` | `component` |
| `cli` | `cli-command` |
| `embedded`, `game-engine` | `symbol` for the public interface; `integration` for each hardware or engine boundary; `config` |
| `data-pipeline` | `job`, `data-model` |

- No page kind is added per language or framework. A register map or a memory layout is a Data Model. A hardware peripheral is an External Integration. An interrupt handler is a Worker or Job.
- The table is exported as `DOCS_INTERFACE_KINDS` from `sdk/src/docs-templates.ts`, shown in the guide, and used by the docs rules' `containerTypes`.
- Generators exist for TypeScript and OpenAPI first (D09). Other languages write `symbol` pages by hand until a generator is added; the page is the same either way.

## Why

What a person wants to know about software does not depend on the language it is written in. What differs is how other code talks to it, and that is one row in a table.

## Rejected

- Language-specific templates (a C template, a Rust template): the fields are the same as `symbol`.
- Leaving low-level projects unsupported: `embedded` and `game-engine` are already container types.
