# Which links load ahead of a tap

## Context

Next.js loads visible links ahead of time. Once every section has a `loading.tsx`, each sidebar would start about 15 Worker requests per page. Cloudflare CPU use was cut deliberately in December 2026.

## Decision

Main navigation links load ahead only when a pointer touches or hovers over them. Links in tables and lists do not load ahead. Static pages keep the default.

## Rationale

The skeleton no longer depends on loading ahead. A touch starts the request slightly before the tap finishes, at the cost of one request for a page the person is about to open.

## Alternatives considered

- Load everything visible: more Worker starts and phone data for pages never opened.
- Never load ahead: gives up the head start.

## Consequences

Phase 1's counts show the number of requests per page before and after.
