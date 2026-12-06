# OPEN: Keep Ideas and Research internal-only by default and defer client-visible boards

Status: Proposed (draft for orchestrator and owner review)

## Context

Issues (`apps/api/src/modules/issues/issues.schemas.ts`), Discussions (`apps/api/src/modules/discussions/discussions.schemas.ts`), and Comments (`apps/api/src/modules/comments/comments.schemas.ts`) each have a `clientVisible` boolean for the Client Portal (`client-portal` module).

Ideas and Research often contain internal strategy, pricing experiments, competitor notes, and unverified agent hypotheses. Exposing them to clients by accident would leak sensitive internal thinking.

## Decision

Make Ideas and Research internal-only in the initial delivery (no `clientVisible` toggle or Client Portal routes in Phases 1 through 5). Add a `clientVisible` flag and public/client idea board only as a follow-up feature gated by the `client-portal` module and explicit per-Idea opt-in.

## Rationale

- Prevents accidental leakage of internal brainstorming and competitor research to clients.
- Keeps initial authorization and UI surface focused on the owner and internal team/agent workflow.

## Alternatives considered

- **Ship `clientVisible` on Ideas in Phase 1:** Adds Client Portal API, UI, and security review scope before the core internal workflow is proven.

## Consequences

- Client Portal users receive `403` / `404` on all `/ideas` and `/research` endpoints.
- The follow-up feature "Public roadmap and client idea board" is tracked as a proposed extra Issue.
