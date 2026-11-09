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
    decisionMarkdown: 'Use postgres for durable storage',
    rationaleMarkdown: 'Reliable and well understood',
    status: 'accepted',
    supersededById: null,
    projectId: 'prj_1',
    number: 1,
    displayId: 'D01',
    planKey: 'PLAN',
    contextMarkdown: 'Need durable storage',
    alternatives: [{ option: 'MySQL', reason: 'Less feature rich' }],
    consequencesMarkdown: 'Good reliability',
    verificationMarkdown: '',
    decidedAt: 1700000000,
    decidedByUserId: 'usr_1',
    decidedByExecutionId: null,
    provenance: 'native',
    sourceRef: null,
    currentRevision: 1,
    createdAt: 1700000000,
    updatedAt: 1700000000,
  }

  it('fetches a decision by number', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: sampleDecision,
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

    const result = await client.delivery.decisions.byNumber(
      'org_1',
      'plan_1',
      'D01'
    )
    expect(result.data).toMatchObject({ id: 'dec_1', displayId: 'D01' })
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/plans/plan_1/decisions/by-number/D01'
    )
  })

  it('updates references for a decision', async () => {
    const sampleRef = {
      object: 'projects.decision-reference',
      id: 'ref_1',
      decisionId: 'dec_1',
      targetType: 'doc',
      targetId: 'doc_1',
      targetBlockId: '',
      relation: 'governs',
      pinnedRevision: null,
      provenance: 'native',
      createdAt: 1700000000,
    }
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              references: [sampleRef],
              referencedBy: [],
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

    const input = {
      add: [
        {
          targetType: 'doc' as const,
          targetId: 'doc_1',
          relation: 'governs' as const,
        },
      ],
    }
    const result = await client.delivery.decisions.references.update(
      'org_1',
      'dec_1',
      input
    )
    expect(result.data?.references).toHaveLength(1)
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/decisions/dec_1/references'
    )
  })

  it('lists references for a decision', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              references: [],
              referencedBy: [],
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

    const result = await client.delivery.decisions.references.list(
      'org_1',
      'dec_1'
    )
    expect(result.data).toEqual({ references: [], referencedBy: [] })
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/decisions/dec_1/references'
    )
  })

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

  it('fetches decision history', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              revisions: [
                {
                  object: 'projects.decision-revision',
                  id: 'rev_1',
                  decisionId: 'dec_1',
                  revision: 1,
                  title: 'Use PostgreSQL',
                  decisionMarkdown: 'Use postgres',
                  rationaleMarkdown: 'Reliable',
                  contextMarkdown: '',
                  alternatives: [],
                  consequencesMarkdown: '',
                  verificationMarkdown: '',
                  note: 'initial',
                  createdByUserId: 'usr_1',
                  createdByExecutionId: null,
                  createdAt: 1700000000,
                },
              ],
              supersedes: [],
              supersededBy: null,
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

    const result = await client.delivery.decisions.history('org_1', 'dec_1')
    expect(result.data?.revisions).toHaveLength(1)
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/decisions/dec_1/revisions'
    )
  })

  it('fetches decision impact', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: {
              decisionId: 'dec_1',
              docs: [],
              briefs: [],
              issues: [],
              goals: [],
              plans: [],
              phases: [],
              softwareEntities: [],
              codePaths: [],
              pullRequests: [],
              conflicts: [],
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

    const result = await client.delivery.decisions.impact('org_1', 'dec_1')
    expect(result.data?.decisionId).toBe('dec_1')
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/decisions/dec_1/impact'
    )
  })

  it('fetches decision checks for project', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(
      async () =>
        new Response(
          JSON.stringify({
            data: [
              {
                code: 'conflicting-accepted',
                decisionId: 'dec_1',
                detail: 'Conflicts with D02',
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

    const result = await client.delivery.decisions.checks('org_1', 'prj_1')
    expect(result.data).toHaveLength(1)
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/projects/prj_1/decisions/checks'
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
    })
    expect(fetch.mock.calls[0][0]).toBe(
      'http://projects.test/v1/organizations/org_1/delivery/projects/prj_1/decisions?status=proposed%2Caccepted'
    )
  })
})
