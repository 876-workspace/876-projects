import { describe, expect, it, vi } from 'vitest'
import { testCredential } from '../test-credential'
vi.mock('server-only', () => ({}))
import { create876ProjectsClient } from '../client'
const item = {
  object: 'projects.active-delivery-work',
  issue: {
    id: 'iss_1',
    identifier: 'PROJ-1',
    title: 'Live work',
    status: 'in-progress',
    assigneeUserId: null,
  },
  project: { id: 'prj_1', key: 'PROJ', name: 'Projects' },
  milestone: null,
  cycle: null,
  run: null,
  currentStep: null,
  orchestrator: null,
  activeExecutions: [],
  branch: null,
  latestActivity: { type: null, at: 1700000000 },
  blocked: false,
  taskCounts: {
    total: 0,
    pending: 0,
    inProgress: 0,
    blocked: 0,
    completed: 0,
    canceled: 0,
    skipped: 0,
    failed: 0,
  },
  verification: { passed: 0, failed: 0, pending: 0, skipped: 0 },
  harnessSession: null,
  developmentLinks: [],
  softwareEntities: [],
}
function setup(data: unknown) {
  const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
    new Response(JSON.stringify({ data, error: null }), {
      headers: { 'content-type': 'application/json' },
    })
  )
  return {
    fetch,
    client: create876ProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    }),
  }
}
describe('active delivery resource', () => {
  it('opts into projection clocks while accepting a previous service without clock metadata', async () => {
    const data = {
      object: 'list',
      data: [],
      has_more: false,
      total_count: null,
      url: '/delivery/active-scopes',
    }
    const { client, fetch } = setup(data)
    const result = await client.delivery.active.scopes('org_1')
    expect(result).toEqual({ data, error: null })
    expect(
      new Headers(fetch.mock.calls[0][1]?.headers).get(
        'x-projects-projection-clock'
      )
    ).toBe('true')
  })
  it('encodes scoped filters/cursor and validates a workflow-only item', async () => {
    const { client, fetch } = setup({
      object: 'list',
      data: [item],
      has_more: false,
      total_count: null,
      url: '/delivery/active',
    })
    const signal = new AbortController().signal
    const result = await client.delivery.active.list(
      'org/1',
      {
        projectId: 'prj_1',
        assigneeUserId: 'user 1',
        milestoneId: 'mil_1',
        cycleId: 'cyc_1',
        limit: 5,
        startingAfter: 'iss_0',
      },
      { signal }
    )
    expect(result.error).toBeNull()
    expect(result.data?.data).toEqual([{ ...item, briefs: [] }])
    const url = new URL(String(fetch.mock.calls[0][0]))
    expect(url.pathname).toBe('/v1/organizations/org%2F1/delivery/active')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      projectId: 'prj_1',
      assigneeUserId: 'user 1',
      milestoneId: 'mil_1',
      cycleId: 'cyc_1',
      limit: '5',
      starting_after: 'iss_0',
    })
    expect(fetch.mock.calls[0][1]?.signal).toBe(signal)
  })
  it('rejects malformed active projection instead of presenting an empty list', async () => {
    const { client } = setup({
      object: 'list',
      data: [{ ...item, run: { id: 'bad' } }],
      has_more: false,
      total_count: null,
      url: '/delivery/active',
    })
    expect((await client.delivery.active.list('org_1')).error?.code).toBe(
      'projects/invalid-response'
    )
  })

  it('preserves exact model variants and normalized/raw reasoning in active summaries', async () => {
    const activeExecution = {
      id: 'agex_1',
      role: 'implementer',
      status: 'running',
      modelProviderKey: 'openai',
      modelKey: 'gpt-6-luna',
      rawModelIdentifier: 'GPT-6.1 Luna',
      reasoningEffort: 'medium',
      rawReasoningEffort: 'low',
      harnessKey: 'codex-cli',
      routeKey: 'native',
      startedAt: 1700000000,
      lastActivityAt: 1700000000,
      reportStatus: null,
      harnessSessionId: null,
    }
    const { client } = setup({
      object: 'list',
      data: [{ ...item, activeExecutions: [activeExecution] }],
      has_more: false,
      total_count: null,
      url: '/delivery/active',
    })

    const result = await client.delivery.active.list('org_1')

    expect(result.data?.data[0]?.activeExecutions[0]).toMatchObject({
      modelProviderKey: 'openai',
      modelKey: 'gpt-6-luna',
      rawModelIdentifier: 'GPT-6.1 Luna',
      reasoningEffort: 'medium',
      rawReasoningEffort: 'low',
    })
  })
})
