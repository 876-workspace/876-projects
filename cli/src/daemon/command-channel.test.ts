import { describe, expect, it, vi } from 'vitest'
import { startCommandChannel } from './command-channel.js'
import type { DaemonApi } from './api.js'

describe('daemon command-channel', () => {
  it('does not launch when machine enrollment or heartbeat validation fails', async () => {
    const commands = vi.fn(),
      launchResume = vi.fn(),
      log = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () => ({ commands, ackCommand: vi.fn() }) as unknown as DaemonApi,
      prepare: async () => {
        throw new Error('Machine ID belongs to a different OS fingerprint.')
      },
      launchResume,
      log,
    })
    try {
      await channel.tick()
      expect(commands).not.toHaveBeenCalled()
      expect(launchResume).not.toHaveBeenCalled()
      expect(log).toHaveBeenCalledWith(
        expect.stringContaining('different OS fingerprint')
      )
    } finally {
      channel.stop()
    }
  })
  it('uses stable machine identity and acknowledges successful launches', async () => {
    const commands = vi
      .fn()
      .mockResolvedValue([{ id: 'cmd', kind: 'resume', executionId: 'exec' }])
    const ackCommand = vi.fn(),
      launchResume = vi.fn().mockResolvedValue(true)
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () =>
        ({
          commands,
          ackCommand,
          capabilities: async () => ({ remoteContinue: true }),
        }) as unknown as DaemonApi,
      launchResume,
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(commands).toHaveBeenCalledWith(
        'machine-uuid',
        expect.any(AbortSignal)
      )
      expect(ackCommand).toHaveBeenCalledWith('cmd')
    } finally {
      channel.stop()
    }
  })
  it('does not resume managed work while draining', async () => {
    const commands = vi.fn(),
      launchResume = vi.fn()
    const channel = startCommandChannel({
      machineId: 'machine-uuid',
      api: () => ({ commands, ackCommand: vi.fn() }) as unknown as DaemonApi,
      isDraining: () => true,
      launchResume,
      log: vi.fn(),
    })
    try {
      await channel.tick()
      expect(commands).not.toHaveBeenCalled()
      expect(launchResume).not.toHaveBeenCalled()
    } finally {
      channel.stop()
    }
  })
})
