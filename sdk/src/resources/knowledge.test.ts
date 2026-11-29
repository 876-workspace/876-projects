import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import {
  walkthroughDeletedSchema,
  walkthroughListSchema,
  walkthroughSchema,
} from '../types/knowledge.js'
import { createKnowledgeResource } from './knowledge.js'

describe('knowledge resource — walkthroughs', () => {
  const resource = createKnowledgeResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('lists, retrieves, creates, updates and deletes walkthroughs on encoded paths', async () => {
    const signal = new AbortController().signal

    await resource.walkthroughs.list(
      'org/1',
      'prj/1',
      { entity: 'invoices', limit: 10, starting_after: 'wlk_0' },
      { signal }
    )
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%2F1/projects/prj%2F1/walkthroughs?entity=invoices&limit=10&starting_after=wlk_0',
        signal,
      },
      walkthroughListSchema
    )

    await resource.walkthroughs.retrieve('org_1', 'prj_1', 'wlk_1', { signal })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/prj_1/walkthroughs/wlk_1',
        signal,
      },
      walkthroughSchema
    )

    const input = {
      entity: 'invoices',
      title: 'Void an invoice',
      steps: [{ instruction: 'Click Void', expected: 'Status becomes void' }],
    }
    await resource.walkthroughs.create('org_1', 'prj_1', input)
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org_1/projects/prj_1/walkthroughs',
        body: input,
        signal: undefined,
      },
      walkthroughSchema
    )

    await resource.walkthroughs.update('org_1', 'prj_1', 'wlk_1', {
      title: 'Void issued invoice',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: '/v1/organizations/org_1/projects/prj_1/walkthroughs/wlk_1',
        body: { title: 'Void issued invoice' },
        signal: undefined,
      },
      walkthroughSchema
    )

    await resource.walkthroughs.delete('org_1', 'prj_1', 'wlk_1', { signal })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org_1/projects/prj_1/walkthroughs/wlk_1',
        signal,
      },
      walkthroughDeletedSchema
    )
  })
})
