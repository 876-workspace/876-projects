import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { financialSummarySchema } from '../types.js'
import { createProjectBillingResource } from './project-billing.js'

import { testCredential } from '../test-credential.js'

describe('project billing resource', () => {
  const resource = createProjectBillingResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('fetches the financial summary with the period query', async () => {
    await resource.financialSummary('org 1', 'prj_1', { from: 10, to: 20 })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: expect.stringContaining('/financial-summary?'),
        signal: undefined,
      },
      financialSummarySchema
    )
    const path = requestMock.mock.calls[0]?.[1]?.path as string
    expect(path).toContain('from=10')
    expect(path).toContain('to=20')
  })

  it('encodes organization and project ids', async () => {
    await resource.retrieve('org/a', 'prj/b')
    const path = requestMock.mock.calls[0]?.[1]?.path as string
    expect(path).toContain('org%2Fa')
    expect(path).toContain('prj%2Fb')
  })
})
