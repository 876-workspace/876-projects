import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const {
  ORGANIZATION_LOGO_MAX_BYTES,
  completeOrganizationLogoUpload,
  organizationLogoUploadRequestSchema,
  removeOrganizationLogo,
  startOrganizationLogoUpload,
} = await import('./organization-logo.js')

const target = { organizationId: 'org_7bQ2', userId: 'user_2kL9mN4q' }
const newUrl =
  'https://assets.876.test/organizations/org_7bQ2/branding/file_new/v1'

function readyFile(overrides: Record<string, unknown> = {}) {
  return {
    object: 'file',
    id: 'file_new',
    status: 'ready',
    owner_type: 'organization',
    owner_id: 'org_7bQ2',
    purpose: 'organization_logo',
    url: newUrl,
    ...overrides,
  }
}

type LogoError = { code: string; message: string }

function setup() {
  const storage = {
    uploads: { create: vi.fn(), complete: vi.fn() },
    files: { delete: vi.fn() },
  }
  storage.files.delete.mockResolvedValue({
    data: { id: 'file_old', deleted: true },
    error: null,
  })
  return {
    storage,
    currentFileId: vi.fn(
      async (): Promise<
        { data: string | null; error: null } | { data: null; error: LogoError }
      > => ({ data: 'file_old', error: null })
    ),
    attach: vi.fn(async (): Promise<LogoError | null> => null),
    detach: vi.fn(async (): Promise<LogoError | null> => null),
  }
}

type Setup = ReturnType<typeof setup>

function uploadOptions(s: Setup) {
  return {
    sourceAppId: '876-invoice',
    storage: s.storage as never,
    currentFileId: s.currentFileId,
    attach: s.attach,
  }
}

function removeOptions(s: Setup) {
  return {
    sourceAppId: '876-books',
    storage: s.storage as never,
    currentFileId: s.currentFileId,
    detach: s.detach,
  }
}

let consoleError: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.clearAllMocks()
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('organizationLogoUploadRequestSchema', () => {
  it('accepts a start request for a PNG within the limit', () => {
    expect(
      organizationLogoUploadRequestSchema.parse({
        action: 'start',
        fileName: 'logo.png',
        contentType: 'image/png',
        sizeBytes: 1024,
      })
    ).toEqual({
      action: 'start',
      fileName: 'logo.png',
      contentType: 'image/png',
      sizeBytes: 1024,
    })
  })

  it.each([
    ['an SVG', { contentType: 'image/svg+xml' }],
    ['an empty file', { sizeBytes: 0 }],
    ['a file over 5 MiB', { sizeBytes: ORGANIZATION_LOGO_MAX_BYTES + 1 }],
    ['a blank name', { fileName: '   ' }],
    ['an extra key', { ownerId: 'org_other' }],
  ])('rejects %s', (_label, override) => {
    expect(
      organizationLogoUploadRequestSchema.safeParse({
        action: 'start',
        fileName: 'logo.png',
        contentType: 'image/png',
        sizeBytes: 1024,
        ...override,
      }).success
    ).toBe(false)
  })

  it('rejects a complete request without a session id', () => {
    expect(
      organizationLogoUploadRequestSchema.safeParse({
        action: 'complete',
        sessionId: '',
      }).success
    ).toBe(false)
  })
})

describe('startOrganizationLogoUpload', () => {
  const start = {
    fileName: 'logo.png',
    contentType: 'image/png' as const,
    sizeBytes: 2048,
  }

  it('opens a session on the organization logo route for this organization', async () => {
    const s = setup()
    const session = { id: 'upl_1', upload_url: 'https://r2.test/put' }
    s.storage.uploads.create.mockResolvedValue({ data: session, error: null })

    const result = await startOrganizationLogoUpload(
      start,
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({ data: session, error: null })
    expect(s.storage.uploads.create).toHaveBeenCalledWith({
      route_key: 'organization.primaryLogo',
      owner_type: 'organization',
      owner_id: 'org_7bQ2',
      actor_user_id: 'user_2kL9mN4q',
      source_app_id: '876-invoice',
      file_name: 'logo.png',
      content_type: 'image/png',
      size_bytes: 2048,
    })
    expect(s.currentFileId).not.toHaveBeenCalled()
  })

  it("keeps Storage's error code when the session cannot open", async () => {
    const s = setup()
    const error = { code: 'storage/forbidden', message: 'Not allowed.' }
    s.storage.uploads.create.mockResolvedValue({ data: null, error })

    const result = await startOrganizationLogoUpload(
      start,
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({ data: null, error })
  })
})

describe('completeOrganizationLogoUpload', () => {
  it('attaches the verified file, then retires the previous logo', async () => {
    const s = setup()
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(),
      error: null,
    })

    const result = await completeOrganizationLogoUpload(
      'upl_1',
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({ data: readyFile(), error: null })
    expect(s.attach).toHaveBeenCalledWith({ fileId: 'file_new', url: newUrl })
    expect(s.storage.files.delete).toHaveBeenCalledWith('file_old', {
      sourceAppId: '876-invoice',
      actorOrgId: 'org_7bQ2',
    })
    expect(s.attach.mock.invocationCallOrder[0]).toBeLessThan(
      s.storage.files.delete.mock.invocationCallOrder[0]
    )
  })

  it('reads the current logo before completing the upload', async () => {
    const s = setup()
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(),
      error: null,
    })

    await completeOrganizationLogoUpload('upl_1', target, uploadOptions(s))

    expect(s.currentFileId.mock.invocationCallOrder[0]).toBeLessThan(
      s.storage.uploads.complete.mock.invocationCallOrder[0]
    )
  })

  it('stops before completing when the current logo cannot be read', async () => {
    const s = setup()
    const error = { code: 'organization/not-found', message: 'Gone.' }
    s.currentFileId.mockResolvedValue({ data: null, error })

    const result = await completeOrganizationLogoUpload(
      'upl_1',
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({ data: null, error })
    expect(s.storage.uploads.complete).not.toHaveBeenCalled()
  })

  it('deletes nothing when the organization had no logo', async () => {
    const s = setup()
    s.currentFileId.mockResolvedValue({ data: null, error: null })
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(),
      error: null,
    })

    await completeOrganizationLogoUpload('upl_1', target, uploadOptions(s))

    expect(s.storage.files.delete).not.toHaveBeenCalled()
  })

  it('deletes nothing when the completed file is already the logo', async () => {
    const s = setup()
    s.currentFileId.mockResolvedValue({ data: 'file_new', error: null })
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(),
      error: null,
    })

    await completeOrganizationLogoUpload('upl_1', target, uploadOptions(s))

    expect(s.storage.files.delete).not.toHaveBeenCalled()
  })

  it("keeps Storage's error and attaches nothing when completion fails", async () => {
    const s = setup()
    const error = {
      code: 'storage/upload-incomplete',
      message: 'No object at the signed key.',
    }
    s.storage.uploads.complete.mockResolvedValue({ data: null, error })

    const result = await completeOrganizationLogoUpload(
      'upl_1',
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({ data: null, error })
    expect(s.attach).not.toHaveBeenCalled()
    expect(s.storage.files.delete).not.toHaveBeenCalled()
  })

  it.each([
    ['owned by another organization', { owner_id: 'org_other' }],
    ['owned by a user', { owner_type: 'user' }],
    ['uploaded for another purpose', { purpose: 'billing_item_image' }],
  ])('refuses a completed file %s', async (_label, override) => {
    const s = setup()
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(override),
      error: null,
    })

    const result = await completeOrganizationLogoUpload(
      'upl_1',
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({
      data: null,
      error: {
        code: 'storage/invalid-owner',
        message: 'The uploaded file is not a logo for this organization.',
      },
    })
    expect(s.attach).not.toHaveBeenCalled()
    expect(s.storage.files.delete).not.toHaveBeenCalled()
  })

  it.each([
    ['not ready', { status: 'pending' }],
    ['missing its public url', { url: null }],
  ])('refuses a completed file that is %s', async (_label, override) => {
    const s = setup()
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(override),
      error: null,
    })

    const result = await completeOrganizationLogoUpload(
      'upl_1',
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({
      data: null,
      error: {
        code: 'storage/upload-verification-failed',
        message: 'The uploaded logo could not be verified. Please try again.',
      },
    })
    expect(s.attach).not.toHaveBeenCalled()
  })

  it('keeps the previous logo when the organization cannot be updated', async () => {
    const s = setup()
    const error = { code: 'organization/update-failed', message: 'No.' }
    s.attach.mockResolvedValue(error)
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(),
      error: null,
    })

    const result = await completeOrganizationLogoUpload(
      'upl_1',
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({ data: null, error })
    expect(s.storage.files.delete).not.toHaveBeenCalled()
  })

  it('still succeeds, and logs, when the previous logo cannot be deleted', async () => {
    const s = setup()
    s.storage.uploads.complete.mockResolvedValue({
      data: readyFile(),
      error: null,
    })
    s.storage.files.delete.mockResolvedValue({
      data: null,
      error: { code: 'storage/file-not-found', message: 'Gone.' },
    })

    const result = await completeOrganizationLogoUpload(
      'upl_1',
      target,
      uploadOptions(s)
    )

    expect(result).toEqual({ data: readyFile(), error: null })
    expect(consoleError).toHaveBeenCalledWith(
      'storage.organization_logo.cleanup_failed organization=org_7bQ2 old=file_old new=file_new'
    )
  })
})

describe('removeOrganizationLogo', () => {
  it('clears the reference first, then deletes the file', async () => {
    const s = setup()

    const result = await removeOrganizationLogo(target, removeOptions(s))

    expect(result).toEqual({ data: { removed: true }, error: null })
    expect(s.storage.files.delete).toHaveBeenCalledWith('file_old', {
      sourceAppId: '876-books',
      actorOrgId: 'org_7bQ2',
    })
    expect(s.detach.mock.invocationCallOrder[0]).toBeLessThan(
      s.storage.files.delete.mock.invocationCallOrder[0]
    )
  })

  it('does nothing when there is no logo', async () => {
    const s = setup()
    s.currentFileId.mockResolvedValue({ data: null, error: null })

    const result = await removeOrganizationLogo(target, removeOptions(s))

    expect(result).toEqual({ data: { removed: false }, error: null })
    expect(s.detach).not.toHaveBeenCalled()
    expect(s.storage.files.delete).not.toHaveBeenCalled()
  })

  it('returns the read error without detaching', async () => {
    const s = setup()
    const error = { code: 'organization/not-found', message: 'Gone.' }
    s.currentFileId.mockResolvedValue({ data: null, error })

    const result = await removeOrganizationLogo(target, removeOptions(s))

    expect(result).toEqual({ data: null, error })
    expect(s.detach).not.toHaveBeenCalled()
  })

  it('keeps the file when the reference cannot be cleared', async () => {
    const s = setup()
    const error = { code: 'organization/update-failed', message: 'No.' }
    s.detach.mockResolvedValue(error)

    const result = await removeOrganizationLogo(target, removeOptions(s))

    expect(result).toEqual({ data: null, error })
    expect(s.storage.files.delete).not.toHaveBeenCalled()
  })

  it('reports success, and logs, when the detached file cannot be deleted', async () => {
    const s = setup()
    s.storage.files.delete.mockResolvedValue({
      data: null,
      error: { code: 'storage/provider-error', message: 'Down.' },
    })

    const result = await removeOrganizationLogo(target, removeOptions(s))

    expect(result).toEqual({ data: { removed: true }, error: null })
    expect(consoleError).toHaveBeenCalledWith(
      'storage.organization_logo.cleanup_failed organization=org_7bQ2 old=file_old new=none'
    )
  })
})
