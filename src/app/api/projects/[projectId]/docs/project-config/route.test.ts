import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), update: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({
  requireApiAccess: mocks.access,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { docs: { updateProjectConfig: mocks.update } },
}))

const { PUT } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'prj_1' }) }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ response: null, orgId: 'org_1' })
  mocks.update.mockResolvedValue({
    data: {
      object: 'projects.docs-project-config',
      archetypes: ['api-first'],
      categoryGroups: ['Start here'],
      updatedAt: 123,
    },
    error: null,
  })
})

describe('PUT Docs project config', () => {
  it('requires Maintain and persists validated archetype selections', async () => {
    const response = await PUT(
      new NextRequest(
        'http://localhost/api/projects/prj_1/docs/project-config',
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ archetypes: ['api-first', 'sdk'] }),
        }
      ),
      context
    )
    expect(mocks.access).toHaveBeenCalledWith({
      module: 'documentation',
      permission: 'docs.maintain',
    })
    expect(mocks.update).toHaveBeenCalledWith(
      'org_1',
      'prj_1',
      { archetypes: ['api-first', 'sdk'] },
      { signal: expect.any(AbortSignal) }
    )
    expect(response.status).toBe(200)
  })

  it('rejects an empty archetype list before calling the service', async () => {
    const response = await PUT(
      new NextRequest(
        'http://localhost/api/projects/prj_1/docs/project-config',
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ archetypes: [] }),
        }
      ),
      context
    )
    expect(response.status).toBe(422)
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('returns authorization failures without persisting', async () => {
    const denied = new Response('Forbidden', { status: 403 })
    mocks.access.mockResolvedValue({ response: denied })
    const response = await PUT(
      new NextRequest(
        'http://localhost/api/projects/prj_1/docs/project-config',
        {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ archetypes: ['api-first'] }),
        }
      ),
      context
    )
    expect(response).toBe(denied)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
