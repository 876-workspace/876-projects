import { describe, expect, it } from 'vitest'
import {
  planLinksSchema,
  planCreateSchema,
  planUpdateSchema,
  planWorkSchema,
  planSummarySchema,
  planningCapabilities,
  normalizePlanTitle,
} from './plans'
import { RICHDOC_BLOCK_TYPES } from './richdoc/schema'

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

  it('accepts rich content and the concurrency token on writes', () => {
    const richdoc = { schema: '876.richdoc', version: 1, blocks: [] }
    expect(
      planCreateSchema.safeParse({
        title: 'Plan',
        contentFormat: 'richdoc',
        content: richdoc,
      }).success
    ).toBe(true)
    expect(
      planCreateSchema.safeParse({ title: 'Plan', body: 'Intent' }).success
    ).toBe(true)
    const updated = planUpdateSchema.safeParse({
      title: 'Plan',
      contentFormat: 'richdoc',
      content: richdoc,
      expectedRevisionId: 'wrv_1',
    })
    expect(updated.success).toBe(true)
    expect(
      planUpdateSchema.safeParse({ expectedRevisionId: 'wrv_1' }).success
    ).toBe(false)
  })

  it('accepts a content-only rich update guarded by the revision token', () => {
    const richdoc = { schema: '876.richdoc', version: 1, blocks: [] }
    const updated = planUpdateSchema.safeParse({
      contentFormat: 'richdoc',
      content: richdoc,
      expectedRevisionId: 'wrv_1',
    })
    expect(updated.success).toBe(true)
  })

  it('reports the stored document format on plan summaries', () => {
    const summary = {
      object: 'projects.plan',
      id: 'wpg_1',
      projectId: 'prj_1',
      title: 'Intent',
      kind: 'exploration',
      status: 'draft',
      summary: null,
      webUrl: 'https://example.test/plans/wpg_1',
      updatedAt: 1,
      currentRevision: 1,
    }
    expect(
      planSummarySchema.safeParse({ ...summary, format: 'markdown' }).success
    ).toBe(true)
    expect(
      planSummarySchema.safeParse({ ...summary, format: 'richdoc' }).success
    ).toBe(true)
    expect(
      planSummarySchema.safeParse({ ...summary, format: 'html' }).success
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

  it('advertises implemented HTML artifacts with byte bounds and no approval gates', () => {
    expect(planningCapabilities.interactiveHtml).toBe(true)
    expect(planningCapabilities.maxInteractiveArtifactBytes).toBe(1048576)
    expect(planningCapabilities.artifactBounds).toEqual({
      maxSourceBytes: 1048576,
      maxFallbackBytes: 8192,
      maxSummaryChars: 4000,
    })
    expect(planningCapabilities.supportedDocumentFormats).toEqual([
      'markdown',
      'richdoc',
    ])
    expect(
      planCreateSchema.safeParse({
        title: 'Plan',
        body: 'Intent',
        status: 'approved',
      }).success
    ).toBe(false)
  })

  it('advertises exactly the implemented RichDoc block inventory', () => {
    expect([...planningCapabilities.supportedBlocks]).toEqual([
      ...RICHDOC_BLOCK_TYPES,
    ])
    expect(planningCapabilities.supportedBlocks).toContain('interactive-html')
    expect(planningCapabilities.supportedBlocks).not.toContain('blockquote')
    expect(planningCapabilities.richComments).toBe(true)
  })

  it('advertises Software Entity reads and ownership-checked writes', () => {
    expect(planningCapabilities.associationTargets.readable).toContain(
      'software-entity'
    )
    expect(planningCapabilities.associationTargets.writable).toContain(
      'software-entity'
    )
    expect(planningCapabilities.softwareEntities).toMatchObject({
      read: true,
      write: true,
    })
  })

  it('accepts user and execution co-attribution on plan writes', () => {
    const created = planCreateSchema.safeParse({
      title: 'Plan',
      body: 'Intent',
      authorUserId: 'usr_owner',
      authorExecutionId: 'agex_author',
    })
    expect(created.success).toBe(true)
    const updated = planUpdateSchema.safeParse({
      body: 'Revised intent',
      authorUserId: 'usr_owner',
      authorExecutionId: 'agex_author',
    })
    expect(updated.success).toBe(true)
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

  it.each([
    ['Implementation Plan — Attribution', 'Attribution'],
    ['Implementation Plan: Attribution', 'Attribution'],
    ['Implementation Plan - Attribution', 'Attribution'],
    ['implementation plan | Attribution', 'Attribution'],
    ['Attribution — Implementation Plan', 'Attribution'],
    ['Attribution: Implementation Plans', 'Attribution'],
    ['  Implementation Plan — Attribution  ', 'Attribution'],
    ['Implementation plan: Implementation Plan: Attribution', 'Attribution'],
  ])('strips redundant affixes from %s', (title, subject) => {
    expect(normalizePlanTitle(title)).toBe(subject)
  })

  it.each([
    'Attribution',
    'Implementation Planner rollout',
    'Planning the release',
    'Implementation Plan',
    'Plan',
  ])('preserves genuine title %s', (title) => {
    expect(normalizePlanTitle(title)).toBe(title)
  })
})
