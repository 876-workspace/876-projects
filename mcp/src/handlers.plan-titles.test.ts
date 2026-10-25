import { describe, expect, it, vi } from 'vitest'
import { issuePlanSchema } from '@876/projects/contracts'

import { config, createClient, textOf } from './handlers.test-fixtures.js'
import { handleIssuePlansUpsert } from './handlers.js'
import { executionCreateSchema } from './schemas.js'

function mockPlan(title: string) {
  return issuePlanSchema.parse({
    object: 'projects.plan',
    id: 'ip_1',
    tenantId: 'tnt_123',
    projectId: 'prj_1',
    issueId: 'iss_1',
    title,
    bodyMarkdown: 'body',
    revisionCount: 2,
    createdAt: 1788400000,
    updatedAt: 1788400000,
  })
}

describe('plan title enforcement', () => {
  it('upsert strips a redundant Plan affix', async () => {
    const { client } = createClient()
    const upsertSpy = vi
      .spyOn(client.delivery.plans, 'upsert')
      .mockResolvedValueOnce({ data: mockPlan('Attribution'), error: null })

    const result = await handleIssuePlansUpsert(client, config, {
      issue: 'PROJ-1',
      title: 'Plan — Attribution',
      bodyMarkdown: 'approach',
    })

    expect(upsertSpy).toHaveBeenCalledWith(
      'org_test_123',
      'PROJ-1',
      expect.objectContaining({ title: 'Attribution' })
    )
    expect(textOf(result)).toContain('Attribution')
  })

  it('upsert preserves genuine subject titles', async () => {
    const { client } = createClient()
    const upsertSpy = vi
      .spyOn(client.delivery.plans, 'upsert')
      .mockResolvedValueOnce({
        data: mockPlan('Planner rollout'),
        error: null,
      })

    await handleIssuePlansUpsert(client, config, {
      issue: 'PROJ-1',
      title: 'Planner rollout',
      bodyMarkdown: 'approach',
    })

    expect(upsertSpy).toHaveBeenCalledWith(
      'org_test_123',
      'PROJ-1',
      expect.objectContaining({ title: 'Planner rollout' })
    )
  })
})

describe('execution reporting guidance', () => {
  it('instructs against inferring the harness from the model', () => {
    expect(executionCreateSchema.shape.harnessKey.description).toContain(
      'never infer it from the model'
    )
  })
})
