import { expect, it, vi } from 'vitest'
import {
  invalidateRequestMemo,
  memoizeRequest,
  withRequestMemo,
} from './request-memo.js'

it('deduplicates parallel queries only within a request and invalidates after writes', async () => {
  const query = vi.fn(async () => 'tenant')
  const read = () => memoizeRequest('tenant:org', query)
  await withRequestMemo(async () => {
    expect(await Promise.all([read(), read()])).toEqual(['tenant', 'tenant'])
    expect(query).toHaveBeenCalledTimes(1)
    invalidateRequestMemo()
    await read()
    expect(query).toHaveBeenCalledTimes(2)
  })
  await withRequestMemo(read)
  expect(query).toHaveBeenCalledTimes(3)
})
