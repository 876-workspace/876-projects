import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { config, createClient } from './handlers.test-fixtures.js'
import { AGENT_CONFIGURATION_TTL_MS } from './feature-cache.js'
import { DEFAULT_FEATURES, toolFeatureEnabled } from './feature-policy.js'
import { createFeatureAwareMcpServer } from './server.js'

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The resources projects_describe lists for the caller. */
async function describedResources(client: Client): Promise<string> {
  const result = await client.callTool({
    name: 'projects_describe',
    arguments: {},
  })
  return (result.content as { text?: string }[])
    .map((block) => block.text ?? '')
    .join('\n')
}

describe('connection feature configuration', () => {
  it('keeps cycle mutations disabled when the cycles feature is off', () => {
    for (const action of ['create', 'update', 'delete']) {
      const name = `cycle.${action}`
      expect(
        toolFeatureEnabled(name, { ...DEFAULT_FEATURES, cycles: false })
      ).toBe(false)
      expect(toolFeatureEnabled(name, DEFAULT_FEATURES)).toBe(true)
    }
  })

  it('hides disabled cycles from describe and keeps the six tools', async () => {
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
    expect(tools).toHaveLength(6)
    expect(await describedResources(client)).not.toMatch(/^cycle: /m)
    expect(client.getInstructions()).not.toMatch(
      /\bcycles?\b|transcript|trace/i
    )
    expect(retrieve).toHaveBeenCalledTimes(1)
    await client.close()
    await server.close()
  })

  it('refreshes changed features without sending a tools list notification', async () => {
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
    const before = (await client.listTools()).tools
    expect(await describedResources(client)).toMatch(/^cycle: /m)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(retrieve).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(AGENT_CONFIGURATION_TTL_MS - 60_000)
    expect(retrieve).toHaveBeenCalledTimes(2)
    expect(changed).not.toHaveBeenCalled()
    expect((await client.listTools()).tools).toEqual(before)
    expect(await describedResources(client)).not.toMatch(/^cycle: /m)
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
    expect(await describedResources(client)).toMatch(/^cycle: /m)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(log).toHaveBeenCalledTimes(1)
    await client.close()
    await server.close()
  })
})
