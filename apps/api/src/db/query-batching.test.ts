import { afterEach, describe, expect, it, vi } from 'vitest'

import { isolateQueryBatching } from './query-batching'

type Request = { transaction?: unknown }

function fakeClient() {
  return {
    _requestHandler: {
      dataloader: { options: { batchBy: (_request: Request) => 'key' } },
    },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('isolateQueryBatching', () => {
  it('leaves the client untouched off Workers', () => {
    vi.stubGlobal('navigator', { userAgent: 'Node.js/24' })
    const client = fakeClient()
    const original = client._requestHandler.dataloader.options.batchBy
    expect(isolateQueryBatching(client)).toBe(client)
    expect(client._requestHandler.dataloader.options.batchBy).toBe(original)
  })

  it('stops batching outside a transaction on Workers', () => {
    vi.stubGlobal('navigator', { userAgent: 'Cloudflare-Workers' })
    const client = isolateQueryBatching(fakeClient())
    const { batchBy } = client._requestHandler.dataloader.options
    expect(batchBy({})).toBeUndefined()
    expect(batchBy({ transaction: { id: 1 } })).toBe('key')
  })

  it('returns a client without the internals unchanged', () => {
    vi.stubGlobal('navigator', { userAgent: 'Cloudflare-Workers' })
    const client = {}
    expect(isolateQueryBatching(client)).toBe(client)
  })
})
