import { describe, expect, it } from 'vitest'
import {
  planLinksSchema,
  planCreateSchema,
  planUpdateSchema,
  planWorkSchema,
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

  it('names a Plan about a Phase Phase Plan', () => {
    expect(
      planCreateSchema.safeParse({
        title: 'Phase outcome notes',
        body: 'Planning content',
        kind: 'phase-plan',
      }).success
    ).toBe(true)
    expect(
      planCreateSchema.safeParse({
        title: 'Ambiguous phase',
        body: 'Planning content',
        kind: 'phase',
      }).success
    ).toBe(false)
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

  it('advertises Software Entity reads without claiming unsupported writes', () => {
    expect(planningCapabilities.associationTargets.readable).toContain(
      'software-entity'
    )
    expect(planningCapabilities.associationTargets.writable).not.toContain(
      'software-entity'
    )
  })

  it('requires explicit Plan work item rows and supports Phase and parent links', () => {
    expect(
      planWorkSchema.parse({
        action: 'create-issues',
        phaseId: null,
        parentIssueId: 'iss_parent',
        items: [{ title: 'Capability', typeKey: 'feature', priority: 'high' }],
      })
    ).toMatchObject({
      phaseId: null,
      parentIssueId: 'iss_parent',
      items: [{ typeKey: 'feature' }],
    })
    expect(
      planWorkSchema.safeParse({
        action: 'create-issues',
        titles: ['Legacy title'],
      }).success
    ).toBe(false)
  })
})
