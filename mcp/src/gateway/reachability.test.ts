import { afterEach, describe, expect, it, vi } from 'vitest'

import { handleRead } from './read.js'
import { handleWrite } from './write.js'
import { createIdempotencyStore } from './idempotency.js'
import { connectedGateway, depsOf, extra } from './test-support.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  vi.restoreAllMocks()
  await close?.()
  close = undefined
})

/**
 * Every route read/write operation is named by resource and action through the
 * gateway tool and reaches `registry.dispatch` with its own id. Dispatch is
 * stubbed here (no fixture per operation), so this proves routing and
 * resolution; the operations' own handlers are covered by their tests and by
 * the dispatch tests in read/write.test.ts.
 */
describe('gateway reachability', () => {
  it('routes every read operation through projects_read', async () => {
    const g = await connectedGateway()
    close = g.close
    const dispatch = vi
      .spyOn(g.registry, 'dispatch')
      .mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] })
    const reads = g.registry.list().filter((op) => op.route === 'read')
    expect(reads.length).toBeGreaterThan(100)
    for (const op of reads) {
      dispatch.mockClear()
      const result = await handleRead(
        depsOf(g),
        { resource: op.resource, action: op.action as 'get', filter: {} },
        extra
      )
      expect(result.isError, op.id).not.toBe(true)
      expect(
        dispatch.mock.calls.map((call) => call[0]),
        op.id
      ).toEqual([op.id])
    }
  })

  it('routes every write operation through projects_write', async () => {
    const g = await connectedGateway()
    close = g.close
    const dispatch = vi
      .spyOn(g.registry, 'dispatch')
      .mockResolvedValue({ content: [{ type: 'text', text: 'ok' }] })
    const writes = g.registry.list().filter((op) => op.route === 'write')
    expect(writes.length).toBeGreaterThan(50)
    for (const op of writes) {
      dispatch.mockClear()
      const result = await handleWrite(
        depsOf(g),
        {
          resource: op.resource,
          action: op.action,
          confirm: true,
          items: [{ input: {} }],
        },
        extra,
        createIdempotencyStore()
      )
      expect(result.isError, op.id).not.toBe(true)
      expect(
        dispatch.mock.calls.map((call) => call[0]),
        op.id
      ).toEqual([op.id])
    }
  })
})
