import { expect, it, vi } from 'vitest'
import Page from './page'
const redirect = vi.hoisted(() => vi.fn())
vi.mock('next/navigation', () => ({ redirect }))
it('redirects the legacy Live route to Agents', () => {
  Page()
  expect(redirect).toHaveBeenCalledWith('/agents')
})
