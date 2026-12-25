import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  projectSchema,
  projectTemplateSchema,
  templatePreviewSchema,
} from '../types.js'
import { createProjectTemplatesResource } from './project-templates.js'

import { testCredential } from '../test-credential.js'

describe('project templates resource', () => {
  const requestMock = vi.mocked(request)
  const resource = createProjectTemplatesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )

  beforeEach(() => requestMock.mockReset())

  it('retrieves a template by id', async () => {
    await resource.retrieve('org_1', 'tmpl/1')
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/project-templates/tmpl%2F1',
        signal: undefined,
      },
      projectTemplateSchema
    )
  })

  it('forwards include flags on preview', async () => {
    const input = {
      startDate: 1788000000,
      includeWorkItems: false,
      includeDependencies: false,
      includeBudgets: false,
    }
    await resource.preview('org_1', 'tmpl_1', input)
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ body: input }),
      templatePreviewSchema
    )
  })

  it('forwards the idempotency key on instantiate', async () => {
    const input = {
      name: 'New project',
      startDate: 1788000000,
      idempotencyKey: 'idem-1',
    }
    await resource.instantiate('org_1', 'tmpl_1', input)
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ body: input }),
      projectSchema
    )
  })
})
