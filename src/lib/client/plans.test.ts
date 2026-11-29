import { expect, it, vi } from 'vitest'
vi.mock('./request.js', () => ({ request: vi.fn() }))
import { request } from './request.js'
import { plansClient } from './plans.js'

it('reads one document using a same-origin URL with encoded identifiers and path', async () => {
  await plansClient.documents.get('project/1', 'plan/1', 'research/a & b.md')
  expect(request).toHaveBeenCalledExactlyOnceWith(
    '/api/projects/project%2F1/plans/plan%2F1/documents/by-path?path=research%2Fa+%26+b.md'
  )
})
