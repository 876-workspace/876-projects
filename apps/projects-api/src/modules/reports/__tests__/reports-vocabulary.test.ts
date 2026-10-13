import { describe, expect, it } from 'vitest'
import { buildVocabularyMetrics } from '../reports.vocabulary-service.js'
import type {
  VocabularyIssueRow,
  VocabularyMilestoneRow,
} from '../reports.vocabulary-repository.js'

function issue(
  id: string,
  overrides: Partial<VocabularyIssueRow> = {}
): VocabularyIssueRow {
  return {
    id,
    projectId: 'prj_1',
    typeKey: 'task',
    milestoneId: null,
    cycleId: null,
    createdAt: 1700000000,
    deletedAt: null,
    ...overrides,
  }
}

function milestone(id: string): VocabularyMilestoneRow {
  return { id, projectId: 'prj_1', createdAt: 1700000000, deletedAt: null }
}

const window = { since: 1700000000, until: 1700100000 }

describe('buildVocabularyMetrics', () => {
  it('returns zero aggregates for empty input', () => {
    const result = buildVocabularyMetrics([], [], window)
    expect(result.issues.total).toBe(0)
    expect(result.issues.withMilestone).toBe(0)
    expect(result.issues.withoutMilestone).toBe(0)
    expect(result.goals).toEqual({ createdInWindow: 0, windowTotalIssues: 0 })
    expect(result.milestones).toEqual({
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
          typeKey: 'goal',
          milestoneId: 'ms_1',
          cycleId: 'cyc_1',
        }),
        issue('iss_2', {
          typeKey: 'goal',
          milestoneId: 'ms_1',
          cycleId: 'cyc_1',
          deletedAt: 1700000001,
        }),
      ],
      [milestone('ms_1'), { ...milestone('ms_2'), deletedAt: 1700000001 }],
      window
    )
    expect(result.issues.total).toBe(1)
    expect(result.goals.createdInWindow).toBe(1)
    expect(result.goals.windowTotalIssues).toBe(1)
    expect(result.milestones.total).toBe(1)
    expect(result.milestones.withSingleIssue).toBe(1)
    expect(result.cycles.issuesWithCycle).toBe(1)
    expect(result.cycles.distinctCyclesAssigned).toBe(1)
  })

  it('buckets milestones into zero/single/multiple and splits cycle assignment', () => {
    const result = buildVocabularyMetrics(
      [
        issue('iss_1', { milestoneId: 'ms_1', cycleId: 'cyc_1' }),
        issue('iss_2', { milestoneId: 'ms_2' }),
        issue('iss_3', { milestoneId: 'ms_2' }),
        issue('iss_4', { typeKey: 'goal', createdAt: 1699999999 }),
        issue('iss_5', { typeKey: 'goal', createdAt: 1700200000 }),
      ],
      [milestone('ms_1'), milestone('ms_2'), milestone('ms_3')],
      window
    )
    // Only the three window issues count toward the Goal denominator.
    expect(result.goals).toEqual({ createdInWindow: 0, windowTotalIssues: 3 })
    expect(result.issues).toEqual({
      total: 5,
      withMilestone: 3,
      withoutMilestone: 2,
    })
    expect(result.milestones).toEqual({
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

  it('counts goals created inside the half-open window only', () => {
    const result = buildVocabularyMetrics(
      [
        issue('iss_1', { typeKey: 'goal', createdAt: 1700000000 }),
        issue('iss_2', { typeKey: 'goal', createdAt: 1700099999 }),
        issue('iss_3', { typeKey: 'goal', createdAt: 1700100000 }),
      ],
      [],
      window
    )
    expect(result.goals).toEqual({ createdInWindow: 2, windowTotalIssues: 2 })
  })
})
