---
id: D11
status: accepted
date: 2026-11-13
---

# D11: An area can be documented on request, and gaps are computed, not guessed

## Context

Progressive documentation fills in only where code changes. The owner owns an ecosystem he did not write and wants to understand it now; much of it may not change for months. There is no way to ask "document Invoices" without inventing a code change, and no agent-facing way to see what is missing: `docs_check` answers for changed paths only. A coverage read exists in the API (see Amendments) but has no tool and does not list the pages an entity lacks at a depth.

Brief kinds are `research`, `design`, `plan`, `implementation`, `review`, `verification`, `other` (`sdk/src/brief-kind.ts`).

## Decision

- **Gaps.** One computation in `apps/api/src/modules/docs`, `computeDocsGaps(project, entity?, depth)`: for the entity and everything under it, the pages the depth requires given the entity kinds and their source bindings, each in the state `missing`, `stub`, `stale`, `incomplete` (D07) or `ok`. It reuses the docs rules and `resolveDocsRequirements`, feeding them the bound paths instead of changed paths.
- **`docs_gaps`**: a read tool over that computation (`guidance/agent-text.md` §3).
- **Coverage** is the same computation, totalled per Application and Product Area, shown in the reader and used to set entity depth (D02).
- **Documentation Run**: a Run that changes no code and documents one entity subtree to the organization's depth. New brief kind `documentation` with the Brief template and report template in `guidance/agent-text.md` §5. The report has a section "Questions for a person" (D14).
- A documentation Run is split by entity: one Brief per Product Area or Subsystem. It reads only the paths bound to its entities.
- The reader offers "Document this area" on an entity whose coverage is incomplete; it creates an Issue with the entity linked. It does not launch an agent.
- Paths that no entity owns cannot be counted: the server knows only bound paths and paths it has seen change. Coverage states this as "Paths seen changing that no entity owns".

## Why

Small, bounded, read-only documentation Briefs are exactly the work a cheap model does well, and they let the owner choose what to understand first.

## Rejected

- Using an `implementation` Brief with a note: its report template requires changes and verification of code.
- A whole-repository documentation command: unbounded cost and unbounded context.

## Amendments

- 2026-11-13: coverage already exists and is extended, not rebuilt. `getProjectDocsCoverage` (`apps/api/src/modules/docs/docs.coverage.ts`) gives every entity one state (`needs-review`, `possibly-stale`, `stub`, `outline`, `documented`) and a backfill queue ordered by severity, domain priority and open obligations. It has no MCP tool and does not say which pages an entity is missing at a depth. The gap computation is added to that module and reuses its states and queue; `docs_gaps` is the MCP tool over it; a documentation Run takes its work from the backfill queue. The hard-coded domain priority (`DOMAIN_PATTERNS`, which ranks 876 Projects' own areas) is replaced by the order the caller asks for, defaulting to state severity only.
