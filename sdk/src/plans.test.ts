import { describe, expect, it } from 'vitest'
import {
  planLinksSchema,
  planCreateSchema,
  planUpdateSchema,
  planWorkSchema,
  planSummarySchema,
  planFeedbackKindSchema,
  planDecisionFeedbackPayloadSchema,
  planCommentFeedbackPayloadSchema,
  planFeedbackCreateSchema,
  planFeedbackResolveSchema,
  planFeedbackSchema,
  planningCapabilities,
  normalizePlanTitle,
  planWebUrl,
  PLAN_DOCUMENT_KINDS,
  PLAN_DOCUMENT_MAX_BYTES,
  PLAN_DOCUMENT_MAX_COUNT,
  planDocumentSummarySchema,
  planDocumentSchema,
} from './plans.js'
import { RICHDOC_BLOCK_TYPES } from './richdoc/schema.js'

describe('planWebUrl', () => {
  it('builds an encoded share URL at the standalone web origin by default', () => {
    expect(planWebUrl('project/1', 'plan 2')).toBe(
      'http://localhost:3008/projects/project%2F1/plans/plan%202'
    )
  })

  it('preserves an explicit origin override', () => {
    expect(planWebUrl('project', 'plan', 'https://override.example.test/')).toBe(
      'https://override.example.test/projects/project/plans/plan'
    )
  })
})

describe('planning contracts', () => {
  it.each(['', '  \n  '])(
    'accepts an empty Markdown body %j on create and update',
    (body) => {
      expect(planCreateSchema.parse({ title: 'Plan', body }).body).toBe('')
      expect(planUpdateSchema.parse({ body }).body).toBe('')
    }
  )

  it('keeps Markdown body size limits and rejects non-string bodies', () => {
    for (const body of [null, 1, 'a'.repeat(100001)]) {
      expect(planCreateSchema.safeParse({ title: 'Plan', body }).success).toBe(
        false
      )
      expect(planUpdateSchema.safeParse({ body }).success).toBe(false)
    }
  })

  it('validates plan document summaries and bodies', () => {
    const summary = {
      id: 'pdoc_1',
      planId: 'wpg_1',
      kind: 'runbook',
      path: 'runbook.md',
      title: 'Runbook',
      byteSize: 4,
      updatedAt: 1,
    }
    expect(PLAN_DOCUMENT_KINDS).toEqual([
      'runbook',
      'guidance',
      'research',
      'verification',
      'reference',
      'other',
    ])
    expect(PLAN_DOCUMENT_MAX_BYTES).toBe(524288)
    expect(PLAN_DOCUMENT_MAX_COUNT).toBe(200)
    expect(planDocumentSummarySchema.parse(summary)).toEqual(summary)
    expect(planDocumentSchema.parse({ ...summary, body: 'test' }).body).toBe(
      'test'
    )
    expect(planDocumentSchema.safeParse(summary).success).toBe(false)
    expect(
      planDocumentSummarySchema.safeParse({ ...summary, kind: 'unknown' })
        .success
    ).toBe(false)
  })
  it('keeps exhibit discovery compact', () => {
    expect(
      Buffer.byteLength(JSON.stringify(planningCapabilities.exhibits))
    ).toBeLessThan(3000)
  })
  it('accepts one document planning a Goal and several Issues', () => {
    expect(
      planLinksSchema.parse([
        { targetType: 'goal', targetId: 'ms_1', relation: 'plans' },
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

  it('keeps canonical Plan writes on their existing API', () => {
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

  it('names a goal Plan about a Goal', () => {
    expect(
      planCreateSchema.safeParse({
        title: 'Goal notes',
        body: 'Planning content',
        kind: 'goal-plan',
      }).success
    ).toBe(true)
    expect(
      planCreateSchema.safeParse({
        title: 'Ambiguous goal',
        body: 'Planning content',
        kind: 'goal',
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

  it('requires explicit Plan work item rows and supports Goal and parent links', () => {
    expect(
      planWorkSchema.parse({
        action: 'create-issues',
        goalId: null,
        parentIssueId: 'iss_parent',
        items: [{ title: 'Capability', typeKey: 'feature', priority: 'high' }],
      })
    ).toMatchObject({
      goalId: null,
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
    ['Plan — Attribution', 'Attribution'],
    ['Plan: Attribution', 'Attribution'],
    ['Plan - Attribution', 'Attribution'],
    ['plan | Attribution', 'Attribution'],
    ['Attribution — Plan', 'Attribution'],
    ['Attribution: Plans', 'Attribution'],
    ['  Plan — Attribution  ', 'Attribution'],
    ['Plan: Plan: Attribution', 'Attribution'],
  ])('strips redundant affixes from %s', (title, subject) => {
    expect(normalizePlanTitle(title)).toBe(subject)
  })

  it.each([
    'Attribution',
    'Planner rollout',
    'Planning the release',
    'Plan',
    'Plan',
  ])('preserves genuine title %s', (title) => {
    expect(normalizePlanTitle(title)).toBe(title)
  })

  it('validates plan feedback schemas', () => {
    expect(planFeedbackKindSchema.safeParse('decision').success).toBe(true)
    expect(planFeedbackKindSchema.safeParse('comment').success).toBe(true)
    expect(planFeedbackKindSchema.safeParse('review').success).toBe(false)

    expect(
      planDecisionFeedbackPayloadSchema.safeParse({ optionId: 'opt_1' }).success
    ).toBe(true)
    expect(
      planDecisionFeedbackPayloadSchema.safeParse({ optionId: '' }).success
    ).toBe(false)
    expect(
      planDecisionFeedbackPayloadSchema.safeParse({ wrong: 'prop' }).success
    ).toBe(false)

    expect(
      planCommentFeedbackPayloadSchema.safeParse({
        contentFormat: 'richdoc',
        content: { schema: '876.richdoc', version: 1, blocks: [] },
      }).success
    ).toBe(true)

    expect(
      planFeedbackCreateSchema.safeParse({
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
        payload: { optionId: 'opt_1' },
      }).success
    ).toBe(true)

    expect(
      planFeedbackResolveSchema.safeParse({ revisionId: 'wrv_2' }).success
    ).toBe(true)
    expect(
      planFeedbackResolveSchema.safeParse({ revisionId: '' }).success
    ).toBe(false)

    expect(
      planFeedbackSchema.safeParse({
        object: 'projects.plan-feedback',
        id: 'pfb_1',
        planId: 'plan_1',
        revisionId: 'wrv_1',
        blockId: 'blk_1',
        kind: 'decision',
        payload: { optionId: 'opt_1' },
        authorUserId: 'usr_1',
        createdAt: 1700000000,
      }).success
    ).toBe(true)
  })
})
