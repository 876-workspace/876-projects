# One canonical record per error code

## Context

Error codes appear only inside endpoint prose. The `876-error-registry` collector and `DocsErrorAnnotation` hold codes and annotations but produce no entities.

## Decision

Each error code is one `error` entity owned by the project that defines it, with `DocsErrorAnnotation` as its prose. The API reference errors page, the SDK error handling page, the error reference catalog and each endpoint or method page read that record. Shared errors are referenced from their owner, never copied. Public pages never show stack traces, database details or raw provider responses.

## Consequences

Endpoint pages list error codes from `raises` relations rather than hand-written tables.
