# Time and size targets

## Context

"Feels instant" needs figures, and phones on Jamaican LTE are the case that matters.

## Decision

At the 75th percentile, on a phone with a 4G connection:

| Measure | Target |
| --- | --- |
| Tap to active item | 50 ms |
| Tap to skeleton, when the page is not ready | 150 ms |
| Launch to stored shell | 300 ms |
| First byte, Worker loaded | 400 ms |
| First byte, Worker cold | 1.2 s |
| Interaction to Next Paint | 200 ms |
| Largest Contentful Paint | 2.5 s |
| Cumulative Layout Shift | 0.1 |

| Size | Limit |
| --- | --- |
| Stored shell inside the worker, compressed | 60 KB |
| Skeleton list in the main bundle, compressed | 15 KB |
| Console Worker start check | 700 ms |

Shell time and data-ready time are always reported separately.

## Rationale

The first two rows are what a person reads as a response. Separate figures stop a fast skeleton from hiding slow data.

## Alternatives considered

- Core Web Vitals only: they do not see in-app moves or the stored shell.

## Consequences

A build that passes a size limit fails its check. A missed time target gets an Issue, not a waiver.
