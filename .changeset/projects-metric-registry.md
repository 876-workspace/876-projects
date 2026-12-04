---
'@876/projects': patch
'@876/projects-api': patch
---

Projects has code-defined metrics and a batch metric query. The SDK exports the contracts and registry as `@876/projects/metrics`, and the client gains `metrics.definitions` and `metrics.query`. On the operator client, the internal summary resource is renamed from `metrics` to `integrationMetrics`.
