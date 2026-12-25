import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

describe('decision SDK resource', () => {
  const sampleDecision = {
    object: 'projects.decision',
    id: 'dec_1',
    tenantId: 'org_1',
    runId: 'run_1',
    planId: 'plan_1',
    phaseId: null,
    stepId: null,
    title: 'Use PostgreSQL',
    kind: 'decision',
    createdByUserId: 'usr_1',
    createdByExecutionId: null,
    bodyMarkdown: 'Use postgres for durable storage',
    status: 'accepted',
    supersededById: null,
    projectId: 'prj_1',
    number: 1,
    displayId: 'D01',
    planKey: 'PLAN',
    category: null,
    alternatives: [{ option: 'MySQL', reason: 'Less feature rich' }],
    consequencesMarkdown: 'Good reliability',
    decidedAt: 1700000000,
    decidedByUserId: 'usr_1',
    decidedByExecutionId: null,
    provenance: 'native',
    sourceRef: null,
    currentRevision: 1,
    createdAt: 1700000000,
    updatedAt: 1700000000,
  }

  it('queries references for a target', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                reference: {
                  object: 'projects.decision-reference',
                  id: 'ref_1',
                  decisionId: 'dec_1',
                  targetType: 'issue',
                  targetId: 'iss_1',
                  targetBlockId: '',
                  relation: 'governs',
                  pinnedRevision: 1,
                  provenance: 'native',
                  createdAt: 1700000000,
                },
                decision: sampleDecision,
              },
            ],
            error: null,
          }),
          { status: 200 }
        )
    )
    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
    })

    const result = await client.delivery.decisions.references.forTarget(
      'org_1',
      {
        targetType: 'issue',
        targetId: 'iss_1',
        relation: 'governs',
      }
    )
    expect(result.data).toHaveLength(1)
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/decision-references?targetType=issue&targetId=iss_1&relation=governs'
    )
  })

  it('lists decisions for project with status array filter', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              data: [],
              total_count: 0,
              has_more: false,
            },
            error: null,
          }),
          { status: 200 }
        )
    )
    const client = createProjectsClient({
      baseUrl: 'http://projects.test',
      credential: testCredential().credential,
      fetch,
    })

    await client.delivery.decisions.listForProject('org_1', 'prj_1', {
      status: ['proposed', 'accepted'],
      q: 'launch plan',
    })
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/projects/prj_1/decisions?status=proposed%2Caccepted&q=launch+plan'
    )
  })
})
