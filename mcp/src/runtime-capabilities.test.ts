import { describe, expect, it, vi } from 'vitest'
import { config, createClient, textOf } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { callOperatorHandler } from './test-support/operations.js'

describe('runtime_capabilities.get tool', () => {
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

    const { registry } = buildProjectsMcpServerWithRegistry(config, operator)

    const res = await callOperatorHandler(
      registry,
      'runtime_capabilities.get',
      {}
    )

    expect(res.isError).toBeFalsy()
    expect(textOf(res)).toBe('Runtime capabilities.')
    expect(operator.delivery.runtimeCapabilities.retrieve).toHaveBeenCalledWith(
      config.organizationId
    )
  })
})
