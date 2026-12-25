import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Config } from './config.js'
import { allText, connectedGateway, extra } from './gateway/test-support.js'
import { policyPreview } from './tool-authorization.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  await close?.()
  close = undefined
})

async function gateway(overrides: Partial<Config> = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  return g
}

const worker: NonNullable<Config['principal']> = {
  role: 'worker',
  grant: { executionId: 'exec_own' },
  capabilities: null,
  expiresAt: 2_000_000_000,
}

const api = (data: unknown) => Response.json({ data, error: null })
const refusal = () =>
  Response.json(
    {
      data: null,
      error: { code: 'projects/forbidden', message: 'API says no.' },
    },
    { status: 403 }
  )

/** The requests to one route; a refusal also looks up guidance. */
const callsTo = (
  fetchMock: { mock: { calls: Parameters<typeof globalThis.fetch>[] } },
  route: string
) => fetchMock.mock.calls.filter(([url]) => String(url).includes(route))

// Operation, and whether a delegated worker may call it.
const RIGHTS: [string, boolean][] = [
  ['issue.delete', false],
  ['time_entry.update', true],
  ['time_entry.delete', true],
  ['template.create', false],
  ['template.update', false],
  ['template.delete', false],
  ['issue_template.list', true],
  ['issue_template.get', true],
  ['issue_template.create', false],
  ['issue_template.update', false],
  ['issue_template.delete', false],
  ['automation_rule.list', true],
  ['automation_rule.get', true],
  ['automation_rule.create', false],
  ['automation_rule.update', false],
  ['automation_rule.enable', false],
  ['automation_rule.disable', false],
  ['automation_rule.delete', false],
  ['webhook_endpoint.list', false],
  ['webhook_endpoint.get', false],
  ['webhook_endpoint.create', false],
  ['webhook_endpoint.update', false],
  ['webhook_endpoint.delete', false],
  ['webhook_delivery.list', false],
  ['project_budget.get', false],
  ['project_budget.set', false],
  ['project_rate.get', false],
  ['project_rate.set', false],
  ['team.list', true],
  ['team.get', true],
  ['team.create', false],
  ['team.update', false],
  ['team.retire', false],
  ['team_member.list', true],
  ['team_member.add', false],
  ['team_member.remove', false],
]

describe('record operations', () => {
  it.each(RIGHTS)('%s: worker allowed = %s', async (name, allowed) => {
    const { config, registry } = await gateway()
    expect(registry.get(name)).toBeDefined()
    expect(policyPreview(name, config).allowed).toBe(true)
    expect(policyPreview(name, { ...config, principal: worker }).allowed).toBe(
      allowed
    )
  })

  it.each(RIGHTS.map(([name]) => name).filter((n) => n.endsWith('.delete')))(
    '%s needs confirm',
    async (name) => {
      const { client, registry } = await gateway()
      const handler = vi.spyOn(registry.get(name)!, 'handler')
      const [resource, action] = name.split('.')
      const result = await client.callTool({
        name: 'projects_write',
        arguments: { resource, action, items: [{ ref: 'x_1', input: {} }] },
      })
      expect(allText(result)).toContain('confirm: true')
      expect(handler).not.toHaveBeenCalled()
    }
  )

  it('passes a refusal by the API on as a refusal', async () => {
    const { fetchMock, registry } = await gateway()
    fetchMock.mockImplementation(async () => refusal())
    const result = await registry.dispatch(
      'automation_rule.disable',
      { rule: 'arl_1' },
      extra
    )
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toMatchObject({
      error: { code: 'projects/forbidden', message: 'API says no.' },
    })
  })

  it('sends a webhook secret to the API and never shows one', async () => {
    const { registry } = await gateway({ integrationToken: 'intc_1.token' })
    const secret = 'a-secret-of-sixteen-or-more'
    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      api({
        object: 'projects.webhook-endpoint',
        id: 'whe_1',
        tenantId: 'tnt_1',
        url: 'https://example.com/hook',
        eventTypes: ['*'],
        enabled: true,
        consecutiveFailures: 0,
        createdAt: 1,
        updatedAt: 1,
        secret,
      })
    )
    vi.stubGlobal('fetch', fetch)
    const result = await registry.dispatch(
      'webhook_endpoint.create',
      { url: 'https://example.com/hook', eventTypes: ['*'], secret },
      extra
    )
    expect(result.isError).not.toBe(true)
    const [, init] = fetch.mock.calls[0]!
    expect(new Headers(init?.headers).get('authorization')).toBe(
      'Bearer intc_1.token'
    )
    expect(String(init?.body)).toContain(secret)
    expect(JSON.stringify(result)).not.toContain(secret)
  })

  it('says how to set up webhooks without an integration token', async () => {
    const { registry } = await gateway()
    const result = await registry.dispatch('webhook_endpoint.list', {}, extra)
    expect(allText(result)).toContain('PROJECTS_INTEGRATION_TOKEN')
  })

  it('names the acting membership of the configured user on Team calls', async () => {
    const { fetchMock, registry } = await gateway({ defaultUserId: 'usr_me' })
    const person = (userId: string, membershipId: string) => ({
      userId,
      membershipId,
      name: userId,
      organizationRole: 'member',
      projectRole: null,
      position: null,
    })
    fetchMock.mockImplementation(async (input) =>
      String(input).includes('/members?')
        ? api({
            members: [person('usr_other', 'mem_1'), person('usr_me', 'mem_2')],
            nextStartingAfter: null,
            directoryIncomplete: false,
          })
        : api({
            object: 'list',
            data: [],
            has_more: false,
            total_count: 0,
            url: '/teams',
          })
    )
    const result = await registry.dispatch('team.list', {}, extra)
    expect(result.isError).not.toBe(true)
    expect(
      new Headers(fetchMock.mock.calls[1]![1]?.headers).get(
        'x-actor-membership-id'
      )
    ).toBe('mem_2')
  })

  it('changes a budget by ID and adds one without, amounts unchanged', async () => {
    const { fetchMock, registry } = await gateway()
    fetchMock.mockImplementation(async () => refusal())
    await registry.dispatch(
      'project_budget.set',
      { project: 'PROJ', scope: 'goal', goal: 'gol_1', amountMinor: 1234567 },
      extra
    )
    await registry.dispatch(
      'project_budget.set',
      { project: 'PROJ', budget: 'bud_1', hours: 40 },
      extra
    )
    const calls = callsTo(fetchMock, '/budgets').map(([url, init]) => [
      init?.method,
      String(url).replace(/^.*\/projects\//, ''),
      JSON.parse(String(init?.body)),
    ])
    expect(calls).toEqual([
      [
        'POST',
        'PROJ/budgets',
        { scope: 'goal', goalId: 'gol_1', amountMinor: 1234567 },
      ],
      ['PATCH', 'PROJ/budgets/bud_1', { hours: 40 }],
    ])
  })
})

describe('time entry changes by a worker', () => {
  async function workerGateway() {
    const g = await gateway({ defaultUserId: 'usr_me', principal: worker })
    vi.spyOn(g.operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    return g
  }

  it('refuses another user and claims only its own', async () => {
    const { fetchMock, registry } = await workerGateway()
    fetchMock.mockImplementation(async () => refusal())
    const other = await registry.dispatch(
      'time_entry.delete',
      { timeEntry: 'te_1', user: 'usr_other' },
      extra
    )
    expect(allText(other)).toContain('only its own time entries')
    expect(callsTo(fetchMock, '/time-entries')).toEqual([])

    const own = await registry.dispatch(
      'time_entry.update',
      { timeEntry: 'te_1', note: 'Reviewed' },
      extra
    )
    const [[, sent]] = callsTo(fetchMock, '/time-entries') as [
      [unknown, RequestInit],
    ]
    expect(JSON.parse(String(sent.body))).toEqual({
      note: 'Reviewed',
      userId: 'usr_me',
    })
    expect(allText(own)).toContain('API says no.')
  })

  it("refuses another worker's entry that is stored in Time", async () => {
    const { operator, registry } = await workerGateway()
    const remove = vi.fn()
    vi.spyOn(operator.host, 'timeConfiguration').mockResolvedValue({
      data: { enabled: true },
      error: null,
    } as never)
    vi.spyOn(operator.host, 'withContext').mockReturnValue({
      time: {
        entries: {
          retrieve: async () => ({
            data: { id: 'te_1', workerId: 'usr_other' },
            error: null,
          }),
          delete: remove,
        },
      },
    } as never)
    const result = await registry.dispatch(
      'time_entry.delete',
      { timeEntry: 'te_1' },
      extra
    )
    expect(allText(result)).toContain('only its own time entries')
    expect(remove).not.toHaveBeenCalled()
  })
})
