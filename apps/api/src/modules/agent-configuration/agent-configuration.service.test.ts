import { describe, expect, it, vi } from 'vitest'
import { readAgentConfiguration } from './agent-configuration.service.js'

describe('agent configuration', () => {
  const context = { organizationId: 'org', userId: 'user', role: 'worker' }

  it('defaults all features on except transcript capture', async () => {
    expect(await readAgentConfiguration(context)).toEqual({
      ...context,
      features: {
        liveSessions: true,
        goals: true,
        cycles: true,
        timeTracking: true,
        captures: true,
        transcriptCapture: false,
      },
    })
  })

  it('passes the caller context to the future Core resolver', async () => {
    const resolver = vi.fn().mockResolvedValue({ goals: false })
    const result = await readAgentConfiguration(context, resolver)
    expect(resolver).toHaveBeenCalledWith(context)
    expect(result.features.goals).toBe(false)
    expect(result.features.transcriptCapture).toBe(false)
  })
})
