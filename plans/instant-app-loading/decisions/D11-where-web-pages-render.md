# OPEN: Where web pages render

## Context

The apps felt faster on one always-running server. On Workers, most lightly spaced requests start the app from nothing. The owner is willing to reconsider hosting on evidence.

## Decision

Recommended default: stay on Workers through this delivery. Settle the question from PROJ-1200, which times the same commit on Workers, on Workers kept loaded by a scheduled request, and on a Node server behind Cloudflare.

Move web page rendering, and nothing else, to Node if both hold after Phases 7, 14 and 15:

- the first byte at the 75th percentile on Workers is still over 1.2 s, and
- Node is at least 40% faster for signed-in Home at the 75th percentile.

## Rationale

The blank page and the frozen tap have causes in our code that a move would not fix. Fixing those first makes the comparison fair.

## Alternatives considered

- Move now: another migration before knowing how much it helps.
- Rule it out: the measurements do not support that.

## Consequences

No phase depends on the answer. Everything here works on either host.
