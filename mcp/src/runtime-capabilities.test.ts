import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import { config, createClient, textOf } from './handlers.test-fixtures.js'
import { buildProjectsMcpServer } from './server.js'

describe('runtime_capabilities_get tool', () => {
  it('returns server advertised runtime capabilities', async () => {
    const { client: operator } = createClient()
    vi.spyOn(
      operator.delivery.runtimeCapabilities,
      'retrieve'
    ).mockResolvedValue({
      data: {
        transcriptUpload: false,
        remoteContinue: false,
        cloudRunners: false,
        modelGuidance: false,
        traceRetentionDays: null,
      },
      error: null,
    })

    const server = buildProjectsMcpServer(config, operator)
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()
    await server.connect(serverTransport)

    const client = new Client({ name: 'test-client', version: '1.0.0' })
    await client.connect(clientTransport)

    const res = await client.callTool({
      name: 'runtime_capabilities_get',
      arguments: {},
    })

    expect(res.isError).toBeFalsy()
    expect(textOf(res)).toBe('Runtime capabilities.')
    expect(operator.delivery.runtimeCapabilities.retrieve).toHaveBeenCalledWith(
      config.organizationId
    )

    await client.close()
    await server.close()
  })
})
