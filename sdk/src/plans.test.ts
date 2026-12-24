import { describe, expect, it } from 'vitest'
import {
  planLinksSchema,
  planCreateSchema,
  planUpdateSchema,
  planWorkSchema,
  planFeedbackKindSchema,
  planDecisionFeedbackPayloadSchema,
  planCommentFeedbackPayloadSchema,
  planFeedbackCreateSchema,
  planFeedbackResolveSchema,
  planFeedbackSchema,
  planningCapabilities,
  normalizePlanTitle,
  planWebUrl,
} from './plans.js'

describe('planWebUrl', () => {
  it('builds an encoded share URL at the standalone web origin by default', () => {
    expect(planWebUrl('project/1', 'plan 2')).toBe(
      'http://localhost:3008/projects/project%2F1/plans/plan%202'
    )
  })

  it('preserves an explicit origin override', () => {
    expect(
      planWebUrl('project', 'plan', 'https://override.example.test/')
    ).toBe('https://override.example.test/projects/project/plans/plan')
  })
})

describe('planning contracts', () => {
  it('keeps Markdown body size limits and rejects non-string bodies', () => {
    for (const body of [null, 1, 'a'.repeat(100001)]) {
      expect(planCreateSchema.safeParse({ title: 'Plan', body }).success).toBe(
        false
      )
      expect(planUpdateSchema.safeParse({ body }).success).toBe(false)
    }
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
