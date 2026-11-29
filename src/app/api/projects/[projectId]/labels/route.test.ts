import { beforeEach, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ access: vi.fn(), setLabels: vi.fn() }))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.access }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { projects: { labels: { set: mocks.setLabels } } },
}))

const { PUT } = await import('./route.js')
const context = { params: Promise.resolve({ projectId: 'project' }) }
const put = (body: unknown) =>
  PUT(
    new Request('https://app.test', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
    context
  )

beforeEach(() => {
  vi.clearAllMocks()
  mocks.access.mockResolvedValue({ orgId: 'org', userId: 'user' })
})

it('forwards labelIds and expectedRevision with label edits', async () => {
  mocks.setLabels.mockResolvedValue({
    data: [{ id: 'lbl_1', name: 'Bug' }],
    error: null,
  })
  const response = await put({ labelIds: ['lbl_1'], expectedRevision: 2 })
  expect(response.status).toBe(200)
  expect(mocks.setLabels).toHaveBeenCalledWith('org', 'project', {
    labelIds: ['lbl_1'],
    expectedRevision: 2,
  })
})

it('answers 409 when the revision conflicts', async () => {
  mocks.setLabels.mockResolvedValue({
    data: null,
    error: {
      code: 'projects/project-revision-conflict',
      message: 'Expected revision 1 but the current revision is 2.',
    },
  })
  const response = await put({ labelIds: ['lbl_1'], expectedRevision: 1 })
  expect(response.status).toBe(409)
  const body = await response.json()
  expect(body.error.code).toBe('projects/project-revision-conflict')
  expect(body.error.message).toBe(
    'Expected revision 1 but the current revision is 2.'
  )
})

it('rejects invalid inputs with 422', async () => {
  const response = await put({ labelIds: 'not-an-array' })
  expect(response.status).toBe(422)
  expect(mocks.setLabels).not.toHaveBeenCalled()
})
