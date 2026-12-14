import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  links: vi.fn(),
  metadata: vi.fn(),
}))
vi.mock('@/lib/auth/api-permission', () => ({ requireApiAccess: mocks.auth }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: {
      previewDuplicateEvidence: mocks.preview,
      consolidateDuplicateEvidence: mocks.apply,
    },
  },
}))
vi.mock('@/lib/attachments/duplicate-evidence', () => ({
  issueStorageFiles: mocks.links,
}))
vi.mock('@/lib/clients/storage', () => ({
  storage: { files: { retrieve: mocks.metadata } },
}))

const { POST, PATCH } = await import('./route.js')
const params = { params: Promise.resolve({ issueRef: 'iss_src' }) }
const pair = {
  duplicateId: 'iss_src',
  canonicalId: 'iss_dest',
  canonicalIdentifier: 'ISS-1',
  marked: true,
  canConsolidate: true,
  items: [],
}
const req = (method: string, body: unknown) =>
  new Request('https://projects.example/api/duplicate-evidence', {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ orgId: 'org', userId: 'user' })
  mocks.preview.mockResolvedValue({ data: pair, error: null })
  mocks.links.mockImplementation(
    async (_actor, id) =>
      new Set(id === 'iss_src' ? ['file_ok', 'file_linked'] : ['file_linked'])
  )
  mocks.metadata.mockResolvedValue({
    data: { original_name: 'Source evidence' },
    error: null,
  })
  mocks.apply.mockResolvedValue({
    data: { added: 1, alreadyPresent: 0, skipped: [] },
    error: null,
  })
})

describe('duplicate evidence from Storage is always scoped to the source link', () => {
  it('only previews live source attachments not already linked to canonical', async () => {
    const response = await POST(
      req('POST', { canonicalIssueRef: 'iss_dest' }),
      params
    )
    expect(response.status).toBe(200)
    expect((await response.json()).data.items).toEqual([
      { kind: 'storage-file', referenceId: 'file_ok', name: 'Source evidence' },
    ])
    expect(mocks.metadata).toHaveBeenCalledTimes(1)
    expect(mocks.apply).not.toHaveBeenCalled()
  })
  it('never stores an arbitrary file ID and counts an existing canonical link without duplicating it', async () => {
    const response = await PATCH(
      req('PATCH', {
        canonicalIssueRef: 'iss_dest',
        selection: [
          { kind: 'storage-file', referenceId: 'file_other' },
          { kind: 'storage-file', referenceId: 'file_ok' },
          { kind: 'storage-file', referenceId: 'file_linked' },
        ],
      }),
      params
    )
    expect(response.status).toBe(200)
    expect(mocks.apply).toHaveBeenCalledWith('org', 'iss_src', {
      canonicalIssueRef: 'iss_dest',
      selection: [{ kind: 'storage-file', referenceId: 'file_ok' }],
    })
    expect((await response.json()).data).toMatchObject({
      added: 1,
      alreadyPresent: 1,
      skipped: [{ kind: 'storage-file', referenceId: 'file_other' }],
    })
  })
  it('does not inspect Storage if the Projects authority rejects the other Issue', async () => {
    mocks.preview.mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found', message: 'Issue not found' },
    })
    expect(
      (await POST(req('POST', { canonicalIssueRef: 'hidden' }), params)).status
    ).toBe(404)
    expect(mocks.links).not.toHaveBeenCalled()
    expect(mocks.apply).not.toHaveBeenCalled()
  })
})
