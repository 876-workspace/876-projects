import { describe, expect, it } from 'vitest'
import { createReleasesResource } from './releases.js'
import type { Runtime } from '../runtime.js'

describe('releases resource', () => {
  it('calls release endpoints correctly', async () => {
    const calls: Array<{ method: string; path: string; body?: unknown }> = []
    const dummyRuntime: Runtime = {
      request: async ({ method, path, body }) => {
        calls.push({ method, path, body })
        if (method === 'DELETE') {
          return { data: { object: 'deleted', id: 'rel_1', deleted: true }, error: null }
        }
        if (path.includes('?')) {
          return {
            data: { object: 'list', data: [], has_more: false },
            error: null,
          }
        }
        return {
          data: {
            object: 'projects.release',
            id: 'rel_1',
            tenantId: 'ten_1',
            projectId: 'prj_1',
            name: 'v1.0.0',
            description: null,
            status: 'planned',
            startDate: null,
            releaseDate: null,
            releasedAt: null,
            createdAt: 1700000000,
            updatedAt: 1700000000,
          },
          error: null,
        }
      },
    }

    const resource = createReleasesResource(dummyRuntime)

    await resource.list('org_1', 'prj_1', { status: 'planned' })
    expect(calls[0]).toEqual({
      method: 'GET',
      path: '/v1/organizations/org_1/projects/prj_1/releases?status=planned',
      body: undefined,
    })

    await resource.create('org_1', 'prj_1', { name: 'v1.0.0' })
    expect(calls[1]).toEqual({
      method: 'POST',
      path: '/v1/organizations/org_1/projects/prj_1/releases',
      body: { name: 'v1.0.0' },
    })

    await resource.retrieve('org_1', 'prj_1', 'rel_1')
    expect(calls[2]).toEqual({
      method: 'GET',
      path: '/v1/organizations/org_1/projects/prj_1/releases/rel_1',
      body: undefined,
    })

    await resource.update('org_1', 'prj_1', 'rel_1', { status: 'released' })
    expect(calls[3]).toEqual({
      method: 'PATCH',
      path: '/v1/organizations/org_1/projects/prj_1/releases/rel_1',
      body: { status: 'released' },
    })

    await resource.remove('org_1', 'prj_1', 'rel_1')
    expect(calls[4]).toEqual({
      method: 'DELETE',
      path: '/v1/organizations/org_1/projects/prj_1/releases/rel_1',
      body: undefined,
    })
  })
})
