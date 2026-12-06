import { describe, expect, it } from 'vitest'

import {
  metricDefinitionSchema,
  type MetricDefinition,
  projectsMetricRegistry,
  type StatisticScope,
} from './index.js'

describe('projectsMetricRegistry', () => {
  const definitions: MetricDefinition[] = projectsMetricRegistry.list()

  it.each(definitions.map((definition) => [definition.key, definition]))(
    '%s parses as a metric definition',
    (_key, definition) => {
      expect(metricDefinitionSchema.safeParse(definition).success).toBe(true)
      expect(definition.owner).toBe('projects')
      expect(definition.inclusion.length).toBeGreaterThan(20)
      if (
        !definition.scopes.includes('platform') ||
        definition.scopes.length > 1
      )
        expect(definition.requires?.modules.length).toBeGreaterThan(0)
      expect(definition.drilldown).toBeUndefined()
    }
  )

  it('registers each planned metric once, with its scopes', () => {
    const scopes = (key: string): StatisticScope[] =>
      [...(projectsMetricRegistry.get(key)?.scopes ?? [])].sort()
    const all = ['goal', 'organization', 'project', 'team', 'user']
    expect(definitions.map((definition) => definition.key)).toEqual([
      'issues-open',
      'issues-in-progress',
      'issues-blocked',
      'issues-overdue',
      'issues-due-soon',
      'issues-unassigned',
      'issues-unestimated',
      'issues-created',
      'issues-completed',
      'issue-cycle-time',
      'issue-lead-time',
      'issues-reopened',
      'issue-reopen-rate',
      'scope-added',
      'scope-removed',
      'time-in-status',
      'project-scope',
      'project-completion',
      'projects-active',
      'projects-at-risk',
      'goals-open',
      'executions-running',
      'executions-failed',
      'ai-executions',
      'ai-api-equivalent-cost',
      'workers-confirmed-running',
      'executions-queued',
      'execution-queue-wait',
      'execution-outcomes',
      'execution-success-rate',
      'executions-per-issue',
      'executions-missing-report',
      'worker-slots-free',
      'quota-remaining',
      'organizations-active',
      'users-active',
      'executions-recorded',
      'ai-executions-platform',
      'ai-organizations-by-model',
      'ai-api-equivalent-cost-platform',
    ])
    expect(scopes('issues-open')).toEqual(all)
    expect(scopes('issues-unassigned')).toEqual([
      'goal',
      'organization',
      'project',
      'team',
    ])
    expect(scopes('project-scope')).toEqual(['project'])
    expect(scopes('projects-active')).toEqual([
      'organization',
      'platform',
      'team',
    ])
    expect(scopes('goals-open')).toEqual(['organization', 'project'])
    expect(scopes('executions-failed')).toEqual([
      'organization',
      'project',
      'user',
    ])
  })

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

  it('keeps flow metrics comparable by day, week and month', () => {
    for (const key of [
      'issues-created',
      'issues-completed',
      'executions-failed',
    ]) {
      const definition = projectsMetricRegistry.get(key)!
      expect(definition.temporal).toBe('flow')
      expect(definition.granularities).toEqual(['day', 'week', 'month'])
      expect(definition.defaultPeriod).toBe('last-30-days')
      expect(definition.comparison).toBe(true)
    }
  })
})
