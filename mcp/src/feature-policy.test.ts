import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { config, createClient } from './handlers.test-fixtures.js'
import { DEFAULT_FEATURES } from './feature-policy.js'
import { createFeatureAwareMcpServer } from './server.js'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('connection feature configuration', () => {
  it('hides disabled cycles and default transcript capture during discovery', async () => {
    const { client: operator } = createClient()
    const retrieve = vi
      .spyOn(operator.agentConfiguration, 'retrieve')
      .mockResolvedValue({
        data: {
          organizationId: config.organizationId,
          userId: null,
          role: 'agent',
          features: { ...DEFAULT_FEATURES, cycles: false },
        },
        error: null,
      })
    const server = await createFeatureAwareMcpServer(config, operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'feature-test', version: '1' })
    await client.connect(ct)
    const tools = (await client.listTools()).tools
    expect(tools.map((tool) => tool.name)).not.toContain('cycle_get')
    expect(tools.map((tool) => tool.name)).not.toContain('cycles_list')
    expect(
      JSON.stringify(
        tools.filter((tool) => tool.name.startsWith('development_policy_'))
      )
    ).not.toMatch(/transcript|trace/i)
    expect(client.getInstructions()).not.toMatch(
      /\bcycles?\b|transcript|trace/i
    )
    expect(retrieve).toHaveBeenCalledTimes(1)
    await client.close()
    await server.close()
  })

  it('refreshes changed features and sends a tools list notification', async () => {
    vi.useFakeTimers()
    const { client: operator } = createClient()
    const retrieve = vi.spyOn(operator.agentConfiguration, 'retrieve')
    const response = (cycles: boolean) =>
      ({
        data: {
          organizationId: config.organizationId,
          userId: null,
          role: 'agent',
          features: { ...DEFAULT_FEATURES, cycles },
        },
        error: null,
      }) as const
    retrieve
      .mockResolvedValueOnce(response(true))
      .mockResolvedValue(response(false))
    const server = await createFeatureAwareMcpServer(config, operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'feature-test', version: '1' })
    const changed = vi.fn()
    client.setNotificationHandler('notifications/tools/list_changed', changed)
    await client.connect(ct)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(changed).toHaveBeenCalled()
    expect(
      (await client.listTools()).tools.map((tool) => tool.name)
    ).not.toContain('cycle_get')
    expect(retrieve).toHaveBeenCalledTimes(2)
    await client.close()
    await server.close()
  })

  it('uses defaults and logs once when reads fail', async () => {
    vi.useFakeTimers()
    const { client: operator } = createClient()
    vi.spyOn(operator.agentConfiguration, 'retrieve').mockRejectedValue(
      new Error('unavailable')
    )
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const server = await createFeatureAwareMcpServer(config, operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'feature-test', version: '1' })
    await client.connect(ct)
    expect((await client.listTools()).tools.map((tool) => tool.name)).toContain(
      'cycle_get'
    )
    await vi.advanceTimersByTimeAsync(60_000)
    expect(log).toHaveBeenCalledTimes(1)
    await client.close()
    await server.close()
  })
})
