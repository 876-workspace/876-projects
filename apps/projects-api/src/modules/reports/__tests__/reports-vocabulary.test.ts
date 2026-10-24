import { describe, expect, it } from 'vitest'
import { buildVocabularyMetrics } from '../reports.vocabulary-service.js'
import type {
  VocabularyIssueRow,
  VocabularyGoalRow,
} from '../reports.vocabulary-repository.js'

function issue(
  id: string,
  overrides: Partial<VocabularyIssueRow> = {}
): VocabularyIssueRow {
  return {
    id,
    projectId: 'prj_1',
    typeKey: 'task',
    goalId: null,
    cycleId: null,
    createdAt: 1700000000,
    deletedAt: null,
    ...overrides,
  }
}

function goal(id: string): VocabularyGoalRow {
  return { id, projectId: 'prj_1', createdAt: 1700000000, deletedAt: null }
}

const window = { since: 1700000000, until: 1700100000 }

describe('buildVocabularyMetrics', () => {
  it('returns zero aggregates for empty input', () => {
    const result = buildVocabularyMetrics([], [], window)
    expect(result.issues.total).toBe(0)
    expect(result.issues.withGoal).toBe(0)
    expect(result.issues.withoutGoal).toBe(0)
    expect(result.goals).toEqual({
      createdInWindow: 0,
      total: 0,
      withZeroIssues: 0,
      withSingleIssue: 0,
      withMultipleIssues: 0,
    })
    expect(result.cycles).toEqual({
      issuesWithCycle: 0,
      issuesWithoutCycle: 0,
      distinctCyclesAssigned: 0,
    })
    expect(result.agentCorrections.status).toBe('unavailable')
  })

  it('excludes deleted rows from every denominator', () => {
    const result = buildVocabularyMetrics(
      [
        issue('iss_1', {
          typeKey: 'task',
          goalId: 'ms_1',
          cycleId: 'cyc_1',
        }),
        issue('iss_2', {
          typeKey: 'task',
          goalId: 'ms_1',
          cycleId: 'cyc_1',
          deletedAt: 1700000001,
        }),
      ],
      [goal('ms_1'), { ...goal('ms_2'), deletedAt: 1700000001 }],
      window
    )
    expect(result.issues.total).toBe(1)
    expect(result.goals.createdInWindow).toBe(1)
    expect(result.goals.total).toBe(1)
    expect(result.goals.withSingleIssue).toBe(1)
    expect(result.cycles.issuesWithCycle).toBe(1)
    expect(result.cycles.distinctCyclesAssigned).toBe(1)
  })

  it('buckets goals into zero/single/multiple and splits cycle assignment', () => {
    const result = buildVocabularyMetrics(
      [
        issue('iss_1', { goalId: 'ms_1', cycleId: 'cyc_1' }),
        issue('iss_2', { goalId: 'ms_2' }),
        issue('iss_3', { goalId: 'ms_2' }),
        issue('iss_4', { typeKey: 'task', createdAt: 1699999999 }),
        issue('iss_5', { typeKey: 'task', createdAt: 1700200000 }),
      ],
      [goal('ms_1'), goal('ms_2'), goal('ms_3')],
      window
    )
    expect(result.issues).toEqual({
      total: 5,
      withGoal: 3,
      withoutGoal: 2,
    })
    expect(result.goals).toEqual({
      createdInWindow: 3,
      total: 3,
      withZeroIssues: 1,
      withSingleIssue: 1,
      withMultipleIssues: 1,
    })
    expect(result.cycles).toEqual({
      issuesWithCycle: 1,
      issuesWithoutCycle: 4,
      distinctCyclesAssigned: 1,
    })
  })

  it('counts Goal records created inside the half-open window only', () => {
    const result = buildVocabularyMetrics(
      [],
      [
        { ...goal('goal_1'), createdAt: window.since },
        { ...goal('goal_2'), createdAt: window.until - 1 },
        { ...goal('goal_3'), createdAt: window.until },
        { ...goal('goal_4'), createdAt: window.since - 1 },
        { ...goal('goal_5'), deletedAt: window.since },
      ],
      window
    )
    expect(result.goals.createdInWindow).toBe(2)
    expect(result.goals.total).toBe(4)
  })
})
