import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { expect, it, vi } from 'vitest'
import { config, createClient } from './handlers.test-fixtures.js'

const launch = vi.hoisted(() => vi.fn())
vi.mock('@876/agent-runtime', async (original) => ({
  ...(await original<typeof import('@876/agent-runtime')>()),
  commandAgentDelegate: launch,
}))
const { buildProjectsMcpServer } = await import('./server.js')

it('infers a delegated caller and returns the connected worker without its credential', async () => {
  const { client: operator } = createClient()
  vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
    data: { id: 'parent', runId: 'run', status: 'running' },
    error: null,
  } as never)
  launch.mockImplementation(async (_env, out) => {
    out.log(
      JSON.stringify({
        ok: true,
        executionId: 'child',
        status: 'connected',
        token: 'must-not-leak',
      })
    )
    return 0
  })
  const server = buildProjectsMcpServer(
    {
      ...config,
      profile: 'agent',
      principal: {
        role: 'orchestrator',
        scopeVersion: 2,
        grant: { executionId: 'parent', runId: 'run', issueIds: ['issue'] },
        capabilities: null,
        expiresAt: 9999999999,
      },
    },
    operator
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(clientTransport)
  try {
    const result = await client.callTool({
      name: 'worker_delegate',
      arguments: {
        taskId: 'task',
        briefId: 'brief',
        issueId: 'issue',
        harness: 'codex',
      },
    })
    expect(result.isError).not.toBe(true)
    expect(JSON.stringify(result)).toContain('child')
    expect(JSON.stringify(result)).not.toContain('must-not-leak')
    expect(launch.mock.calls[0]?.[2]).toEqual(
      expect.arrayContaining([
        '--run',
        'run',
        '--parent-execution',
        'parent',
        '--task',
        'task',
        '--brief',
        'brief',
      ])
    )
    launch.mockImplementationOnce(async (_env, out) => {
      out.log(
        JSON.stringify({
          ok: false,
          code: 'MODEL_UNSUPPORTED',
          error: 'Model selection is unavailable',
        })
      )
      return 1
    })
    const failure = await client.callTool({
      name: 'worker_delegate',
      arguments: {
        taskId: 'task',
        briefId: 'brief',
        issueId: 'issue',
        harness: 'codex',
      },
    })
    expect(failure.isError).toBe(true)
    expect(JSON.stringify(failure)).toContain('MODEL_UNSUPPORTED')
  } finally {
    await client.close()
    await server.close()
  }
})

it('does not expose orchestration tools to a worker credential', async () => {
  const { client: operator } = createClient()
  const server = buildProjectsMcpServer(
    {
      ...config,
      profile: 'agent',
      principal: {
        role: 'worker',
        scopeVersion: 2,
        grant: { executionId: 'worker', runId: 'run', issueIds: ['issue'] },
        capabilities: null,
        expiresAt: 9999999999,
      },
    },
    operator
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(clientTransport)
  try {
    const names = (await client.listTools()).tools.map((tool) => tool.name)
    expect(names).not.toContain('worker_delegate')
    expect(names).not.toContain('dispatch_start')
    expect(names).toContain('access_request')
  } finally {
    await client.close()
    await server.close()
  }
})

it('lets a managed host prepare and bind its own worker without launching another', async () => {
  launch.mockClear()
  const { client: operator } = createClient()
  const prepare = vi
    .spyOn(operator.delivery.delegation, 'prepare')
    .mockResolvedValue({
      data: {
        executionId: 'child',
        runId: 'run',
        taskId: 'task',
        briefId: 'brief',
        issueId: 'issue',
        claim: 'pjdc_once',
        claimExpiresAt: 9999999999,
      },
      error: null,
    })
  const bind = vi
    .spyOn(operator.delivery.delegation, 'bind')
    .mockResolvedValue({ data: { bound: true }, error: null })
  const update = vi
    .spyOn(operator.delivery.delegation, 'runtimeUpdate')
    .mockResolvedValue({ data: { updated: true }, error: null })
  const server = buildProjectsMcpServer(
    {
      ...config,
      profile: 'agent',
      principal: {
        role: 'orchestrator',
        scopeVersion: 2,
        grant: { executionId: 'parent', runId: 'run', issueIds: ['issue'] },
        capabilities: null,
        expiresAt: 9999999999,
      },
    },
    operator
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'managed-host', version: '1' })
  await client.connect(clientTransport)
  try {
    const prepared = await client.callTool({
      name: 'delegation_prepare',
      arguments: {
        taskId: 'task',
        briefId: 'brief',
        issueId: 'issue',
        sourceRef: 'host-attempt',
        harness: 'codex',
        hostSupportsMcp: true,
      },
    })
    expect(prepared.isError).not.toBe(true)
    expect(prepare).toHaveBeenCalledWith(
      config.organizationId,
      'run',
      expect.objectContaining({
        parentExecutionId: 'parent',
        hostSupportsMcp: true,
      })
    )
    const bound = await client.callTool({
      name: 'delegation_bind',
      arguments: {
        executionId: 'child',
        provider: 't3',
        authority: 'external',
        taskRef: 'host-task',
      },
    })
    expect(bound.isError).not.toBe(true)
    expect(bind).toHaveBeenCalledWith(
      config.organizationId,
      'child',
      expect.objectContaining({
        parentExecutionId: 'parent',
        provider: 't3',
        authority: 'external',
        taskRef: 'host-task',
      })
    )
    const observed = await client.callTool({
      name: 'delegation_runtime_update',
      arguments: {
        executionId: 'child',
        status: 'failed',
        terminationReason: 'Host reported failure',
      },
    })
    expect(observed.isError).not.toBe(true)
    expect(update).toHaveBeenCalledWith(
      config.organizationId,
      'child',
      expect.objectContaining({ parentExecutionId: 'parent', status: 'failed' })
    )
    expect(launch).not.toHaveBeenCalled()
  } finally {
    await client.close()
    await server.close()
  }
})

it('allows an authorized unbound operator to decide a request using its recorded parent', async () => {
  vi.stubEnv('PROJECTS_EXECUTION_ID', '')
  vi.stubEnv('PROJECTS_CALLER_EXECUTION_ID', '')
  const { client: operator } = createClient()
  vi.spyOn(operator.delivery.delegation, 'getAccessRequest').mockResolvedValue({
    data: { parentExecutionId: 'parent' },
    error: null,
  } as never)
  const decide = vi
    .spyOn(operator.delivery.delegation, 'decideAccessRequest')
    .mockResolvedValue({ data: { status: 'approved' }, error: null })
  const server = buildProjectsMcpServer(config, operator)
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(clientTransport)
  try {
    const result = await client.callTool({
      name: 'access_grant',
      arguments: { requestId: 'request', approve: true },
    })
    expect(result.isError).not.toBe(true)
    expect(decide).toHaveBeenCalledWith(config.organizationId, 'request', {
      parentExecutionId: 'parent',
      approve: true,
      reason: undefined,
    })
  } finally {
    vi.unstubAllEnvs()
    await client.close()
    await server.close()
  }
})

it('exposes organization routing settings through the Projects client', async () => {
  const { client: operator } = createClient()
  const policy = {
    harnessOrder: ['codex'],
    modelsByHarness: { codex: 'model-key' },
    profilesByRole: {
      implementer: ['agy-sonnet', 'agy-argon'],
      researcher: ['agy-flash'],
    },
  }
  const read = vi
    .spyOn(operator.agentConfiguration, 'routing')
    .mockResolvedValue({
      data: { policy, resolvedModels: { codex: 'native-model' } },
      error: null,
    })
  const update = vi
    .spyOn(operator.agentConfiguration, 'updateRouting')
    .mockResolvedValue({ data: policy, error: null })
  const server = buildProjectsMcpServer(config, operator)
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(clientTransport)
  try {
    const getRes = await client.callTool({
      name: 'agent_routing_get',
      arguments: {},
    })
    expect(getRes.isError).not.toBe(true)
    expect(read).toHaveBeenCalledWith(config.organizationId)
    expect(JSON.stringify(getRes)).toContain('agy-sonnet')
    expect(
      (
        await client.callTool({
          name: 'agent_routing_config',
          arguments: policy,
        })
      ).isError
    ).not.toBe(true)
    expect(update).toHaveBeenCalledWith(config.organizationId, policy)
  } finally {
    await client.close()
    await server.close()
  }
})

it('exposes route_health_list in agent and orchestrator profiles and passes harness filter', async () => {
  const { client: operator } = createClient()
  const listRouteHealth = vi
    .spyOn(operator.delivery.routeHealth, 'list')
    .mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            id: 'arth_1',
            tenantId: 'tnt_1',
            scopeKey: 'agy|*|claude-sonnet-4-6',
            harnessKey: 'agy',
            account: null,
            model: 'claude-sonnet-4-6',
            status: 'suspended',
            reason: 'quota',
            resetAt: 1762641300,
            detail: 'Individual quota reached',
            observedAt: 1762637700,
            observedByExecutionId: 'agex_1',
            createdAt: 1762637700,
            updatedAt: 1762637700,
          },
        ],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_test_123/delivery/route-health',
      },
      error: null,
    })

  const server = buildProjectsMcpServer(
    {
      ...config,
      profile: 'agent',
    },
    operator
  )
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(clientTransport)
  try {
    const tools = (await client.listTools()).tools
    const routeHealthTool = tools.find(
      (tool) => tool.name === 'route_health_list'
    )
    expect(routeHealthTool).toBeDefined()
    expect(routeHealthTool?.description).toBe(
      'List suspended model routes (quota, login, invalid model) with their reset times, and routes restored in the last 24 hours.'
    )

    const result = await client.callTool({
      name: 'route_health_list',
      arguments: { harness: 'agy' },
    })
    expect(result.isError).not.toBe(true)
    expect(listRouteHealth).toHaveBeenCalledWith(config.organizationId, {
      active: true,
      harness: 'agy',
    })
    expect(JSON.stringify(result)).toContain('agy|*|claude-sonnet-4-6')
  } finally {
    await client.close()
    await server.close()
  }

  const orchServer = buildProjectsMcpServer(
    {
      ...config,
      profile: 'orchestrator',
      principal: {
        role: 'orchestrator',
        scopeVersion: 2,
        grant: { executionId: 'parent', runId: 'run', issueIds: ['issue'] },
        capabilities: null,
        expiresAt: 9999999999,
      },
    },
    operator
  )
  const [orchClientTransport, orchServerTransport] =
    InMemoryTransport.createLinkedPair()
  await orchServer.connect(orchServerTransport)
  const orchClient = new Client({ name: 'test-orch', version: '1' })
  await orchClient.connect(orchClientTransport)
  try {
    const orchTools = (await orchClient.listTools()).tools.map(
      (tool) => tool.name
    )
    expect(orchTools).toContain('route_health_list')
  } finally {
    await orchClient.close()
    await orchServer.close()
  }
})
