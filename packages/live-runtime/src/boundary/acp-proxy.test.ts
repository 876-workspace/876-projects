import { describe, expect, it } from 'vitest'
import {
  AcpAdmissionProxy,
  parseAcpFrame,
  type AcpAdmissionPort,
} from './acp-proxy'

function proxyWith(
  admission: AcpAdmissionPort,
  seen: string[] = []
): AcpAdmissionProxy {
  return new AcpAdmissionProxy({
    sessionId: 'native_1',
    admission,
    passthrough: async (frame) => {
      seen.push(frame.method ?? '(response)')
      if (frame.method && frame.id !== undefined && frame.id !== null)
        return `${JSON.stringify({ jsonrpc: '2.0', id: frame.id, result: 'ok' })}\n`
      return null
    },
  })
}

const admit: AcpAdmissionPort = {
  check: async () => ({ admitted: true }),
}
const deny: AcpAdmissionPort = {
  check: async () => ({ admitted: false, reasonCode: 'observer-not-attached' }),
}

function request(id: number, method: string, params: unknown = {}): string {
  return JSON.stringify({ jsonrpc: '2.0', id, method, params })
}

describe('acp admission proxy', () => {
  it('rejects malformed frames without forwarding', () => {
    expect(parseAcpFrame('not json')).toBe(null)
    expect(parseAcpFrame('{"jsonrpc":"1.0"}')).toBe(null)
  })

  it('denies mediated calls while unadmitted and never forwards them', async () => {
    const seen: string[] = []
    const proxy = proxyWith(deny, seen)
    for (const method of [
      'session/request_permission',
      'fs/write_text_file',
      'terminal/create',
    ]) {
      const answer = await proxy.route(request(1, method))
      const parsed = JSON.parse(answer as string)
      expect(parsed.error.code).toBe(-32000)
      expect(parsed.error.message).toContain('observer-not-attached')
      expect(parsed.error.message).toContain('held')
    }
    expect(seen).toEqual([])
    expect(proxy.mediated['fs/write_text_file']).toEqual({
      allowed: 0,
      denied: 1,
    })
  })

  it('forwards mediated calls once admitted', async () => {
    const seen: string[] = []
    const proxy = proxyWith(admit, seen)
    const answer = await proxy.route(
      request(7, 'fs/write_text_file', { path: '/repo/a.ts' })
    )
    expect(JSON.parse(answer as string)).toMatchObject({ id: 7, result: 'ok' })
    expect(seen).toEqual(['fs/write_text_file'])
    expect(proxy.mediated['fs/write_text_file']).toEqual({
      allowed: 1,
      denied: 0,
    })
  })

  it('fails closed when the admission check itself errors', async () => {
    const proxy = proxyWith({
      check: async () => {
        throw new Error('broker down')
      },
    })
    const answer = await proxy.route(request(3, 'terminal/create'))
    const parsed = JSON.parse(answer as string)
    expect(parsed.error.code).toBe(-32000)
    expect(parsed.error.message).toContain('held')
  })

  it('passes read-only and unknown traffic through untouched', async () => {
    const seen: string[] = []
    const proxy = proxyWith(deny, seen)
    const read = await proxy.route(request(4, 'fs/read_text_file'))
    expect(JSON.parse(read as string)).toMatchObject({ id: 4, result: 'ok' })
    const notify = await proxy.route(
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'session/update',
        params: {},
      })
    )
    expect(notify).toBe(null)
    expect(seen).toEqual(['fs/read_text_file', 'session/update'])
    expect(proxy.mediated).toEqual({})
  })

  it('refuses mediated calls without an id', async () => {
    const proxy = proxyWith(admit)
    const answer = await proxy.route(
      JSON.stringify({
        jsonrpc: '2.0',
        method: 'fs/write_text_file',
        params: {},
      })
    )
    expect(JSON.parse(answer as string).error.code).toBe(-32600)
  })
})
