import { describe, expect, it } from 'vitest'
import type { ProjectProgress } from '@876/projects/project-progress'

import {
  activityActorLabel,
  describeAuthor,
  formatPrecisionDate,
  formatRatio,
  presentHealth,
  readinessChecks,
  sinceLastUpdate,
  summarizeWorkGraph,
} from './overview-model.js'

const DAY = 86_400
const progress = (
  over: Partial<ProjectProgress['work']> = {}
): ProjectProgress => ({
  object: 'projects.project-progress',
  schemaVersion: 1,
  projectId: 'p',
  generatedAt: 0,
  work: {
    total: 10,
    completed: 4,
    started: 3,
    notStarted: 3,
    canceled: 0,
    countRatio: 0.4,
    estimate: { total: 0, completed: 0, unestimated: 10, ratio: null },
    ...over,
  },
  runs: { active: 1, completed: 2, failed: 1 },
  verification: {
    verified: 1,
    pending: 2,
    failed: 0,
    checks: { verified: 1, pending: 2, failed: 0, skipped: 0 },
    criteria: { verified: 0, pending: 0, failed: 0 },
  },
  documentation: { current: 1, pending: 0 },
})

describe('presentHealth', () => {
  it('reads no-signal as "No update yet" without inventing an age', () => {
    expect(presentHealth('no-signal', null, 1000)).toMatchObject({
      label: 'No update yet',
      ageLabel: null,
      stale: false,
    })
  })
  it('keeps the latest update age and flags a stale one in words', () => {
    const view = presentHealth('on-track', 1_000_000, 1_000_000 + 20 * DAY)
    expect(view.stale).toBe(true)
    expect(view.description).toContain('stale')
    expect(view.ageLabel).toBe('20 days ago')
  })
})

describe('formatRatio', () => {
  it('shows null as nothing to measure, never 0%', () => {
    expect(formatRatio(null)).toBe('Nothing to measure')
    expect(formatRatio(0)).toBe('0%')
  })
})

describe('formatPrecisionDate', () => {
  const march = Date.UTC(2026, 2, 5) / 1000
  it('labels at the stored precision', () => {
    expect(formatPrecisionDate(march, 'year')).toBe('2026')
    expect(formatPrecisionDate(march, 'quarter')).toBe('Q1 2026')
    expect(formatPrecisionDate(march, 'half')).toBe('H1 2026')
    expect(formatPrecisionDate(march, 'month')).toBe('Mar 2026')
    expect(formatPrecisionDate(march, 'day')).toBe('5 Mar 2026')
    expect(formatPrecisionDate(null, 'day')).toBe('Not set')
  })
})

describe('describeAuthor', () => {
  const labels = { u1: 'Ada', u2: 'Grace' }
  it('names the agent and its owner, never System', () => {
    const text = describeAuthor(
      {
        actor: { kind: 'agent', label: 'Codex', ownerUserId: 'u2' },
        source: 'agent-draft',
        authorUserId: null,
        authorExecutionId: 'x1',
      },
      labels
    )
    expect(text).toBe('Written by Codex · Owner Grace')
    expect(text).not.toMatch(/system/i)
  })
  it('names a person and labels automation', () => {
    expect(
      describeAuthor(
        {
          actor: null,
          source: 'manual',
          authorUserId: 'u1',
          authorExecutionId: null,
        },
        labels
      )
    ).toBe('Written by Ada')
    expect(
      describeAuthor(
        {
          actor: null,
          source: 'automation',
          authorUserId: null,
          authorExecutionId: null,
        },
        labels
      )
    ).toBe('Posted by automation')
  })
})

describe('sinceLastUpdate', () => {
  it('diffs against the snapshot on the update, not other data', () => {
    const snapshot = progress()
    const current = progress({ completed: 6 })
    const rows = sinceLastUpdate({ progress: snapshot }, current)
    expect(rows).toEqual([{ label: 'Work completed', from: 4, to: 6 }])
  })
  it('returns null when there is no readable snapshot', () => {
    expect(sinceLastUpdate(null, progress())).toBeNull()
    expect(
      sinceLastUpdate({ progress: { schemaVersion: 9 } }, progress())
    ).toBeNull()
  })
})

describe('readinessChecks and graph', () => {
  it('lists remaining counts per check', () => {
    const checks = readinessChecks(progress())
    expect(checks.find((c) => c.id === 'runs')?.remaining).toBe(1)
    expect(checks.find((c) => c.id === 'docs')?.remaining).toBe(0)
  })
  it('summarizes the Work graph in text', () => {
    const text = summarizeWorkGraph({
      object: 'projects.project-progress-history',
      schemaVersion: 1,
      projectId: 'p',
      basis: 'work-progress',
      generatedAt: 1732000000,
      points: [
        { date: 0, scope: 5, completed: 1 },
        { date: DAY, scope: 8, completed: 4 },
      ],
    })
    expect(text).toContain('scope went from 5 to 8')
    expect(text).toContain('4 remaining')
  })
})

describe('activityActorLabel', () => {
  it('keeps people, agents and system distinct', () => {
    expect(activityActorLabel('user', 'u1', { u1: 'Ada' })).toEqual({
      kind: 'Person',
      name: 'Ada',
    })
    expect(activityActorLabel('execution', 'x', {}).kind).toBe('Agent')
    expect(activityActorLabel('system', null, {}).kind).toBe('System')
  })
})
