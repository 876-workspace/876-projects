import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { changeEntryListSchema, changeEntrySchema } from '../types.js'
import { createChangeEntriesResource } from './releases.js'

const runtime = buildRuntime({
  baseUrl: 'http://localhost:4030',
  credential: testCredential().credential,
})
const base = '/v1/organizations/org_1/projects/prj_1'
const requestMock = vi.mocked(request)

describe('change entries resource', () => {
  const resource = createChangeEntriesResource(runtime)
  beforeEach(() => requestMock.mockReset())

  it('creates and lists entries', async () => {
    await resource.create('org_1', 'prj_1', 'sdk', {
      summary: 'Added a thing',
      category: 'added',
    })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: `${base}/release-units/sdk/change-entries`,
        body: { summary: 'Added a thing', category: 'added' },
        signal: undefined,
      },
      changeEntrySchema
    )
    await resource.list('org_1', 'prj_1', 'sdk', { unreleased: true })
    expect(requestMock).toHaveBeenLastCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: `${base}/release-units/sdk/change-entries?unreleased=true`,
        signal: undefined,
      },
      changeEntryListSchema
    )
  })
})
