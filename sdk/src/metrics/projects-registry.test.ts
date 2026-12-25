import { describe, expect, it } from 'vitest'

import { type MetricDefinition, projectsMetricRegistry } from './index.js'

describe('projectsMetricRegistry', () => {
  const definitions: MetricDefinition[] = projectsMetricRegistry.list()

  it('exposes only aggregate count or grouped money metrics at platform scope, never split by organization', () => {
    const platform = definitions.filter((definition) =>
      definition.scopes.includes('platform')
    )
    expect(platform.map((definition) => definition.key).sort()).toEqual([
      'ai-api-equivalent-cost-platform',
      'ai-executions-platform',
      'ai-organizations-by-model',
      'executions-recorded',
      'issues-created',
      'organizations-active',
      'projects-active',
      'users-active',
    ])
    for (const definition of platform) {
      expect(['count', 'money']).toContain(definition.unit)
      expect(
        definition.dimensions.some((dimension) =>
          /organi[sz]ation/.test(dimension.key)
        )
      ).toBe(false)
    }
    for (const key of [
      'ai-executions-platform',
      'ai-organizations-by-model',
      'ai-api-equivalent-cost-platform',
    ]) {
      expect(projectsMetricRegistry.get(key)?.inclusion).toMatch(
        /Platform scope only; never names an organization\.$/
      )
    }
  })

  it('registers money metrics with grouped currency mode', () => {
    const moneyMetrics = definitions.filter((d) => d.unit === 'money')
    expect(moneyMetrics.map((d) => d.key).sort()).toEqual([
      'ai-api-equivalent-cost',
      'ai-api-equivalent-cost-platform',
    ])
    for (const metric of moneyMetrics) {
      expect(metric.currencyMode).toBe('grouped')
    }
  })
})
