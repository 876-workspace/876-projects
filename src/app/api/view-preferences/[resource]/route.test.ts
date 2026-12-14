import { beforeEach, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({
  access: vi.fn(),
  stored: vi.fn(),
  save: vi.fn(),
}))
vi.mock('@/lib/auth/api-context', () => ({
  getProjectsApiContext: mock.access,
}))
vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: mock.stored,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: { preferences: { set: mock.save } },
}))

import { GET, PATCH } from './route'

const scope = { params: Promise.resolve({ resource: 'issues.status' }) }
const empty = { defaultViewRef: null, favoriteViewRefs: [] }
function patch(input: unknown) {
  return new Request('http://local/api/view-preferences/issues.status', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mock.access.mockResolvedValue({ orgId: 'org_1', userId: 'member_1' })
  mock.stored.mockResolvedValue({ data: { views: {}, revision: 0 } })
  mock.save.mockResolvedValue({ data: { revision: 1 }, error: null })
})

it('uses the server-side workspace and actor for writes; never trusts body scope', async () => {
  const denied = await PATCH(
    patch({
      operation: 'favorite',
      viewRef: 'saved:view_1',
      userId: 'foreign',
    }),
    scope
  )
  expect(denied.status).toBe(422)
  expect(mock.save).not.toHaveBeenCalled()
  const response = await PATCH(
    patch({ operation: 'favorite', viewRef: 'saved:view_1' }),
    scope
  )
  expect(response.ok).toBe(true)
  expect(mock.save).toHaveBeenCalledWith(
    'org_1',
    'views.personal',
    {
      value: {
        'issues.status': { ...empty, favoriteViewRefs: ['saved:view_1'] },
      },
      scopeType: 'user',
      scopeId: 'member_1',
      expectedRevision: 0,
    },
    { actorUserId: 'member_1' }
  )
})

it('loads stored favorites and default in a different browser without a cookie', async () => {
  mock.stored.mockResolvedValue({
    data: {
      views: {
        'issues.status': {
          defaultViewRef: 'system:completed',
          favoriteViewRefs: ['system:started'],
        },
      },
      revision: 4,
    },
  })
  const response = await GET(new Request('http://new-browser'), scope)
  expect(mock.stored).toHaveBeenCalledWith('org_1', 'member_1')
  expect(await response.json()).toMatchObject({
    data: {
      defaultViewRef: 'system:completed',
      favoriteViewRefs: ['system:started'],
    },
  })
})

it('uses optimistic revisions and does not overwrite a change made in another browser', async () => {
  mock.stored.mockResolvedValue({
    data: { views: { 'goals.status': empty }, revision: 5 },
  })
  mock.save.mockResolvedValue({
    data: null,
    error: { code: 'projects/preference-revision-conflict' },
  })
  const response = await PATCH(
    patch({ operation: 'set-default', viewRef: 'system:completed' }),
    scope
  )
  expect(response.status).toBe(409)
  expect(mock.save).toHaveBeenCalledWith(
    'org_1',
    'views.personal',
    expect.objectContaining({
      expectedRevision: 5,
      value: {
        'goals.status': empty,
        'issues.status': { ...empty, defaultViewRef: 'system:completed' },
      },
    }),
    { actorUserId: 'member_1' }
  )
})

it('denies unauthenticated requests before reading or writing any view', async () => {
  mock.access.mockResolvedValue(null)
  expect((await GET(new Request('http://new-browser'), scope)).status).toBe(401)
  expect(
    (await PATCH(patch({ operation: 'clear-default' }), scope)).status
  ).toBe(401)
  expect(mock.stored).not.toHaveBeenCalled()
  expect(mock.save).not.toHaveBeenCalled()
})


it('persists ordered pins using the existing personal row, without changing favorites', async () => {
  mock.stored.mockResolvedValue({ data: { views: {
    'issues.status': { defaultViewRef: 'system:active', favoriteViewRefs: ['system:mine'], pinnedViewRefs: ['system:active'] },
  }, revision: 8 } })
  const target = { params: Promise.resolve({ resource: 'issues.status' }) }
  const response = await PATCH(patch({ operation: 'pin', viewRef: 'saved:view_1' }), target)
  expect(response.status).toBe(200)
  const { data } = await response.json()
  expect(data).toEqual({
    defaultViewRef: 'system:active',
    favoriteViewRefs: ['system:mine'],
    pinnedViewRefs: ['system:active', 'saved:view_1'],
  })
})

it('rejects an eleventh pin before writing the personal row', async () => {
  mock.stored.mockResolvedValue({ data: { views: {
    'issues.status': {
      defaultViewRef: null, favoriteViewRefs: [],
      pinnedViewRefs: Array.from({ length: 10 }, (_, i) => `saved:view_${i}`),
    },
  }, revision: 3 } })
  const response = await PATCH(
    patch({ operation: 'pin', viewRef: 'saved:view_12' }),
    { params: Promise.resolve({ resource: 'issues.status' }) }
  )
  expect(response.status).toBe(422)
  expect(mock.save).not.toHaveBeenCalled()
})
