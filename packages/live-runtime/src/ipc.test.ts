import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { brokerCall, brokerDataDir, brokerSocketPath, serveBroker } from './ipc'

const closers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (closers.length) await closers.pop()!()
})

describe('broker socket paths', () => {
  it('uses a well-known runtime path per platform', () => {
    expect(brokerSocketPath('/home/user', 'linux')).toBe(
      '/home/user/.876/runtime/broker.sock'
    )
    expect(brokerSocketPath('C:\\Users\\u', 'win32')).toBe(
      '\\\\.\\pipe\\876-live-broker'
    )
    expect(brokerDataDir('/home/user')).toBe('/home/user/.876/runtime')
  })
})

describe('broker RPC', () => {
  async function serve(
    handler: (method: string, params: Record<string, unknown>) => unknown
  ) {
    const dir = await mkdtemp(join(tmpdir(), 'live-runtime-ipc-'))
    const socketPath = join(dir, 'broker.sock')
    const { close } = await serveBroker(socketPath, handler)
    closers.push(close)
    return socketPath
  }

  it('round-trips a call and result', async () => {
    const socketPath = await serve((method, params) => ({
      method,
      echo: params['value'],
    }))
    await expect(
      brokerCall(socketPath, 'check', { value: 42 })
    ).resolves.toEqual({ method: 'check', echo: 42 })
  })

  it('surfaces handler failures as call rejections', async () => {
    const socketPath = await serve(() => {
      throw new Error('boom')
    })
    await expect(brokerCall(socketPath, 'check')).rejects.toThrow('boom')
  })

  it('fails fast when no broker listens', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'live-runtime-ipc-'))
    await expect(
      brokerCall(join(dir, 'missing.sock'), 'check', {}, 200)
    ).rejects.toThrow()
  })

  it('times out a stuck broker instead of hanging the guard', async () => {
    const socketPath = await serve(() => new Promise(() => {}))
    await expect(brokerCall(socketPath, 'check', {}, 100)).rejects.toThrow(
      'timed out'
    )
  })
})
