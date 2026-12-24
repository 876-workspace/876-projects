import { describe, expect, it } from 'vitest'

import {
  activityListSchema,
  customRecordGetSchema,
  customRecordsListSchema,
  timeEntriesListSchema,
  timeSummaryQuerySchema,
} from './schemas.js'

describe('rollout input schemas', () => {
  it('time_entry.list accepts filters and converts ISO windows', () => {
    const parsed = timeEntriesListSchema.safeParse({
      projectId: 'prj_1',
      from: '2026-09-01T00:00:00.000Z',
      to: 1789000000,
      billable: true,
      approvalStatus: 'approved',
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.from).toBe(
        Math.floor(Date.parse('2026-09-01T00:00:00.000Z') / 1000)
      )
    }
    expect(
      timeEntriesListSchema.safeParse({ approvalStatus: 'bogus' }).success
    ).toBe(false)
    expect(timeEntriesListSchema.safeParse({ extra: true }).success).toBe(false)
  })

  it('time_summary requires groupBy and a valid window', () => {
    expect(
      timeSummaryQuerySchema.safeParse({
        groupBy: 'project',
        from: 1788400000,
        to: 1789000000,
      }).success
    ).toBe(true)
    expect(
      timeSummaryQuerySchema.safeParse({ groupBy: 'project', from: 1788400000 })
        .success
    ).toBe(false)
    expect(
      timeSummaryQuerySchema.safeParse({
        groupBy: 'bogus',
        from: 1788400000,
        to: 1789000000,
      }).success
    ).toBe(false)
    expect(
      timeSummaryQuerySchema.safeParse({
        groupBy: 'project',
        from: 'not-a-date',
        to: 1789000000,
      }).success
    ).toBe(false)
  })

  it('custom records schemas require module scope', () => {
    expect(customRecordsListSchema.safeParse({ module: 'mcm_1' }).success).toBe(
      true
    )
    expect(customRecordsListSchema.safeParse({}).success).toBe(false)
    expect(
      customRecordsListSchema.safeParse({ module: 'mcm_1', limit: 101 }).success
    ).toBe(false)
    expect(
      customRecordGetSchema.safeParse({ module: 'mcm_1', record: 'mcr_1' })
        .success
    ).toBe(true)
    expect(customRecordGetSchema.safeParse({ module: 'mcm_1' }).success).toBe(
      false
    )
  })

  it('activity.list requires a project and bounds limit', () => {
    expect(activityListSchema.safeParse({ projectId: 'prj_1' }).success).toBe(
      true
    )
    expect(activityListSchema.safeParse({}).success).toBe(false)
    expect(
      activityListSchema.safeParse({ projectId: 'prj_1', limit: 101 }).success
    ).toBe(false)
    expect(
      activityListSchema.safeParse({ projectId: 'prj_1', extra: true }).success
    ).toBe(false)
  })
})
