import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getError } from '../../../http/errors.js'
import { enforceIssueProjectDates } from '../issue-project-dates.js'

const retrieve = vi.hoisted(() => vi.fn())
vi.mock('../../preferences/preferences.service.js', () => ({ retrieve }))

const seconds = (date: string) => Date.parse(date) / 1000
const project = {
  id: 'prj_1',
  startDate: seconds('2026-10-15T00:00:00Z'),
  startDatePrecision: 'day',
  targetDate: seconds('2026-11-01T00:00:00Z'),
  targetDatePrecision: 'month',
}

describe('Issue project date boundaries', () => {
  beforeEach(() => {
    retrieve.mockReset()
    retrieve.mockResolvedValue({ value: true })
  })

  it('uses the project-selected UTC precision instead of treating the month as its first day', async () => {
    await expect(
      enforceIssueProjectDates('org_1', project, {
        dueDate: seconds('2026-11-30T23:59:59Z'),
        plannedStartDate: seconds('2026-10-15T01:00:00Z'),
      })
    ).resolves.toBeNull()
    expect(retrieve).toHaveBeenCalledWith(
      'org_1',
      'planning.enforceProjectDateBoundaries',
      { projectId: project.id },
      expect.objectContaining({ userId: null })
    )
    await expect(
      enforceIssueProjectDates('org_1', project, {
        plannedFinishDate: seconds('2026-12-01T00:00:00Z'),
      })
    ).resolves.toMatchObject({
      code: 'projects/invalid-request',
      param: 'plannedFinishDate',
    })
  })

  it('accepts blank dates and missing bounds and leaves the feature off by default', async () => {
    await expect(
      enforceIssueProjectDates('org_1', project, { dueDate: null })
    ).resolves.toBeNull()
    expect(retrieve).not.toHaveBeenCalled()
    retrieve.mockResolvedValue({ value: false })
    await expect(
      enforceIssueProjectDates('org_1', project, { dueDate: 0 })
    ).resolves.toBeNull()
    retrieve.mockResolvedValue({ value: true })
    await expect(
      enforceIssueProjectDates(
        'org_1',
        { ...project, startDate: null },
        { dueDate: 0 }
      )
    ).resolves.toBeNull()
  })

  it('fails closed if an authoritative preference read fails', async () => {
    retrieve.mockResolvedValue(getError('projects/preference-forbidden'))
    await expect(
      enforceIssueProjectDates('org_1', project, { dueDate: 0 })
    ).resolves.toMatchObject({
      code: 'projects/preference-forbidden',
    })
  })
})
