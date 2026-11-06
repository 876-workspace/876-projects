import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'

const phase = {
  object: 'projects.plan-phase',
  id: 'pphase_1',
  tenantId: 'ten_1',
  projectId: 'prj_1',
  planId: 'plan_1',
  number: 1,
  name: 'Phase 1',
  title: 'Schema',
  objectiveMarkdown: '',
  status: 'planned',
  position: 1,
  issueIds: ['iss_1'],
  createdByUserId: null,
  createdByExecutionId: null,
  createdAt: 1,
  updatedAt: 1,
}

function clientWith(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () =>
      new Response(JSON.stringify({ data, error: null }), { status: 200 })
  )
  const client = createProjectsClient({
    baseUrl: 'http://projects.test',
    credential: testCredential().credential,
    fetch,
  })
  return { client, fetch }
}

describe('plan phases SDK', () => {
  it('replaces the issue links with PUT', async () => {
    const { client, fetch } = clientWith(phase)
    const result = await client.plans.phases.setIssues(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1',
      ['iss_1']
    )
    expect(result.data).toMatchObject({ name: 'Phase 1', issueIds: ['iss_1'] })
    const [url, init] = fetch.mock.calls[0]!
    expect(String(url)).toContain(
      '/organizations/org/projects/prj_1/plans/plan_1/phases/pphase_1/issues'
    )
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(String(init?.body))).toEqual({ issueIds: ['iss_1'] })
  })

  it('lists notes with a limit and phase briefs for the current brief', async () => {
    const list = {
      object: 'list',
      data: [],
      has_more: false,
      total_count: 0,
      url: '/x',
    }
    const { client, fetch } = clientWith(list)
    await client.plans.phases.listNotes('org', 'prj_1', 'plan_1', 'pphase_1', {
      limit: 5,
    })
    expect(String(fetch.mock.calls[0]![0])).toContain('/pphase_1/notes?limit=5')
    await client.delivery.phases.briefs('org', 'pphase_1', { current: true })
    expect(String(fetch.mock.calls[1]![0])).toContain(
      '/delivery/phases/pphase_1/briefs?current=true'
    )
  })

  it('gets the computed docs draft', async () => {
    const { client, fetch } = clientWith({
      object: 'projects.phase-docs-draft',
      phaseId: 'pphase_1',
      markdown: '# Phase 1',
    })
    const result = await client.plans.phases.docsDraft(
      'org',
      'prj_1',
      'plan_1',
      'pphase_1'
    )
    expect(String(fetch.mock.calls[0]![0])).toContain('/pphase_1/docs-draft')
    expect(result.data?.markdown).toBe('# Phase 1')
  })
})
