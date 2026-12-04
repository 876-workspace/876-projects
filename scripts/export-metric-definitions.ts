#!/usr/bin/env tsx
/**
 * Prints the Projects metric definitions as JSON. The 876 hosted adapter keeps
 * this output as its mirror (`packages/projects-hosted/src/statistics/`), so the
 * hosted package never imports Projects internals. Regenerate after any change
 * to `sdk/src/metrics/registry/`:
 *
 *   pnpm tsx scripts/export-metric-definitions.ts > projects-metrics.generated.json
 */
import { projectsMetricRegistry } from '../sdk/src/metrics/index.js'

process.stdout.write(
  `${JSON.stringify(
    {
      owner: projectsMetricRegistry.owner,
      categories: projectsMetricRegistry.categories(),
      definitions: projectsMetricRegistry.list(),
    },
    null,
    2
  )}\n`
)
