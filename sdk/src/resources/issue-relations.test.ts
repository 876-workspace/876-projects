import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { issueRelationListSchema } from '../types.js'
import { createIssueRelationsResource } from './issue-relations.js'

import { testCredential } from '../test-credential.js'

describe('issue-relations resource', () => {
  const resource = createIssueRelationsResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('encodes issue refs with special characters', async () => {
    await resource.list('org 1', 'iss/1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        path: '/v1/organizations/org%201/issues/iss%2F1/relations',
      }),
      issueRelationListSchema
    )
  })
})
