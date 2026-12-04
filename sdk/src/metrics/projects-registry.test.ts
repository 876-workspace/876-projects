import { describe, expect, it } from 'vitest'

import {
  metricDefinitionSchema,
  type MetricDefinition,
  projectsMetricRegistry,
  type StatisticScope,
} from './index.js'

describe('projectsMetricRegistry', () => {
  const definitions = projectsMetricRegistry.list()

  it.each(definitions.map((definition) => [definition.key, definition]))(
    '%s parses as a metric definition',
    (_key, definition) => {
      expect(metricDefinitionSchema.safeParse(definition).success).toBe(true)
      expect(definition.owner).toBe('projects')
      expect(definition.inclusion.length).toBeGreaterThan(20)
      expect(definition.requires?.modules.length).toBeGreaterThan(0)
      expect((definition as MetricDefinition).drilldown).toBeUndefined()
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
      'project-scope',
      'project-completion',
      'projects-active',
      'projects-at-risk',
      'goals-open',
      'executions-running',
      'executions-failed',
    ])
    expect(scopes('issues-open')).toEqual(all)
    expect(scopes('issues-unassigned')).toEqual([
      'goal',
      'organization',
      'project',
      'team',
    ])
    expect(scopes('project-scope')).toEqual(['project'])
    expect(scopes('projects-active')).toEqual(['organization', 'team'])
    expect(scopes('goals-open')).toEqual(['organization', 'project'])
    expect(scopes('executions-failed')).toEqual([
      'organization',
      'project',
      'user',
    ])
  })

  it('registers no money metric', () =>
    expect(definitions.some((definition) => definition.unit === 'money')).toBe(
      false
    ))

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
