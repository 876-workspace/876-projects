import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../request.js', () => ({ request: vi.fn() }))
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createSoftwareResource } from './software.js'
import {
  softwareEntityListSchema,
  softwareBindingReviewInputSchema,
} from '../types/software.js'

const resource = createSoftwareResource(
  buildRuntime({
    baseUrl: 'http://localhost:4030',
    credential: testCredential().credential,
  })
)
const mock = vi.mocked(request)

beforeEach(() => mock.mockReset())

describe('software transport', () => {
  it('requires a replacement path and forwards a retarget review', async () => {
    expect(
      softwareBindingReviewInputSchema.safeParse({ action: 'retarget' }).success
    ).toBe(false)
    await resource.reviewBinding('org_1', 'project_1', 'entity_1', 'link_1', {
      action: 'retarget',
      locator: 'src/repaired.ts',
    })
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'POST',
        body: { action: 'retarget', locator: 'src/repaired.ts' },
        path: '/v1/organizations/org_1/projects/project_1/software-entities/entity_1/bindings/link_1/review',
      }),
      expect.anything()
    )
  })
  it('forwards the maintainer review-state filter', async () => {
    await resource.list('org_1', 'project_1', {
      reviewState: 'proposed',
      q: 'source adapter',
    })
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/projects/project_1/software-entities?q=source+adapter&review_state=proposed',
        signal: undefined,
      },
      softwareEntityListSchema
    )
  })
  it('requests entity decisions', async () => {
    await resource.entityDecisions('org_1', 'entity_1')
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org_1/software/entities/entity_1/decisions',
        signal: undefined,
      },
      expect.anything()
    )
  })
})
