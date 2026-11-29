import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../request.js', () => ({ request: vi.fn() }))
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createSoftwareResource } from './software.js'
import {
  softwareEntityListSchema,
  softwareBindingReviewInputSchema,
  softwareRelationInputSchema,
  softwareEntityDetailSchema,
  systemMapSchema,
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
  it('reads the organization System map', async () => {
    mock.mockResolvedValue({ data: null, error: null } as never)
    await resource.systemMap('org_1')
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        method: 'GET',
        path: '/v1/organizations/org_1/docs/system-map',
      }),
      systemMapSchema
    )
  })

  it.each(['prj_b', 'BILL'])(
    'forwards a relation target Project (%s)',
    async (toProject) => {
      await resource.relate('org_1', 'project_1', 'entity_1', {
        toEntityId: 'entity_2',
        toProject,
        type: 'depends-on',
      })
      expect(mock).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          method: 'POST',
          path: '/v1/organizations/org_1/projects/project_1/software-entities/entity_1/relations',
          body: { toEntityId: 'entity_2', toProject, type: 'depends-on' },
        }),
        expect.anything()
      )
    }
  )
  it('accepts same-Project input and rejects empty target Projects', () => {
    expect(
      softwareRelationInputSchema.parse({
        toEntityId: 'entity_2',
        type: 'depends-on',
      })
    ).toEqual({ toEntityId: 'entity_2', type: 'depends-on' })
    expect(
      softwareRelationInputSchema.safeParse({
        toEntityId: 'entity_2',
        toProject: '  ',
        type: 'depends-on',
      }).success
    ).toBe(false)
  })
  it.each([null, { id: 'prj_b', key: 'BILL', name: 'Billing' }])(
    'preserves otherProject in entity detail (%j)',
    (otherProject) => {
      const relationSchema = softwareEntityDetailSchema.shape.relations.element
      const input = {
        id: 'relation_1',
        fromEntityId: 'entity_1',
        toEntityId: 'entity_2',
        type: 'depends-on',
        note: null,
        relatedEntity: { id: 'entity_2', key: 'billing', name: 'Billing' },
        otherProject,
        createdAt: 1,
      }
      expect(relationSchema.parse(input)).toEqual(input)
      expect(
        relationSchema.safeParse({ ...input, otherProject: { id: 'prj_b' } })
          .success
      ).toBe(false)
    }
  )
  it('removes a relation through the source Project and entity', async () => {
    const controller = new AbortController()
    await resource.removeRelation(
      'org_1',
      'project_1',
      'entity_1',
      'relation/1',
      { signal: controller.signal }
    )
    expect(mock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org_1/projects/project_1/software-entities/entity_1/relations/relation%2F1',
        signal: controller.signal,
      },
      expect.anything()
    )
  })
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
