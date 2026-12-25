import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('server-only', () => ({}))

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { ganttSchema } from '../types.js'
import { createGanttResource } from './gantt.js'

import { testCredential } from '../test-credential.js'

describe('gantt resource', () => {
  const resource = createGanttResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('passes zoom and includeSubItems as query params', async () => {
    await resource.retrieve('org 1', 'prj_1', {
      zoom: 'month',
      includeSubItems: false,
    })
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'GET',
        path: expect.stringContaining('zoom=month'),
      }),
      ganttSchema
    )
    const path = requestMock.mock.calls[0]?.[1]?.path as string
    expect(path).toContain('includeSubItems=false')
  })

  it('encodes organization and project ids', async () => {
    await resource.retrieve('org/a', 'prj/b', { zoom: 'day' })
    const path = requestMock.mock.calls[0]?.[1]?.path as string
    expect(path).toContain('org%2Fa')
    expect(path).toContain('prj%2Fb')
  })
})
