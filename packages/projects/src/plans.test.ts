import { describe, expect, it } from 'vitest'
import {
  planLinksSchema,
  planCreateSchema,
  planUpdateSchema,
  planningCapabilities,
} from './plans'

describe('planning contracts', () => {
  it('accepts one document planning a Phase and several Issues', () => {
    expect(
      planLinksSchema.parse([
        { targetType: 'phase', targetId: 'ms_1', relation: 'plans' },
        { targetType: 'issue', targetId: 'iss_1', relation: 'plans' },
        { targetType: 'issue', targetId: 'iss_2', relation: 'plans' },
      ])
    ).toHaveLength(3)
  })

  it('rejects duplicate links and unbounded batches', () => {
    const link = { targetType: 'issue', targetId: 'iss_1', relation: 'plans' }
    expect(planLinksSchema.safeParse([link, link]).success).toBe(false)
    expect(
      planLinksSchema.safeParse(
        Array.from({ length: 101 }, (_, i) => ({
          ...link,
          targetId: `iss_${i}`,
        }))
      ).success
    ).toBe(false)
  })

  it('keeps canonical implementation plan writes on their existing API', () => {
    expect(
      planCreateSchema.safeParse({
        title: 'Plan',
        body: 'Intent',
        kind: 'implementation',
      }).success
    ).toBe(false)
    expect(planUpdateSchema.safeParse({ kind: 'implementation' }).success).toBe(
      false
    )
    expect(planUpdateSchema.safeParse({}).success).toBe(false)
  })

  it('does not advertise future HTML execution or approval gates', () => {
    expect(planningCapabilities.interactiveHtml).toBe(false)
    expect(planningCapabilities.supportedDocumentFormats).toEqual(['markdown'])
    expect(
      planCreateSchema.safeParse({
        title: 'Plan',
        body: 'Intent',
        status: 'approved',
      }).success
    ).toBe(false)
  })
})
