import { beforeEach, describe, expect, it, vi } from 'vitest'

const storageMocks = vi.hoisted(() => ({
  list: vi.fn(),
  retrieve: vi.fn(),
  createReadUrl: vi.fn(),
}))

vi.mock('../../platform/service-credential.js', () => ({
  serviceCredential: vi.fn(() => ({ value: 'test-credential' })),
}))

const { setProvidersForTest } = await import('../../../providers/index.js')
const { createAttachmentStorage } =
  await import('../record-attachments.storage.js')

function callersOf(mock: { mock: { calls: unknown[][] } }): unknown[] {
  return mock.mock.calls.map((call) => call[call.length - 1])
}

beforeEach(() => {
  vi.clearAllMocks()
  setProvidersForTest({
    storage: {
      createClient: () => ({
        resourceLinks: { list: storageMocks.list },
        files: {
          retrieve: storageMocks.retrieve,
          createReadUrl: storageMocks.createReadUrl,
        },
      }),
    } as never,
  })
  storageMocks.list.mockResolvedValue({ data: { data: [] }, error: null })
  storageMocks.retrieve.mockResolvedValue({
    data: {
      id: 'file_1',
      original_name: 'shot.png',
      content_type: 'image/png',
      size_bytes: 12,
      status: 'ready',
    },
    error: null,
  })
  storageMocks.createReadUrl.mockResolvedValue({
    data: null,
    error: { code: 'storage/file-not-found', message: 'missing' },
  })
})

describe('record attachment caller assertions', () => {
  it('lists links with organization identity and no fabricated user', async () => {
    const storage = createAttachmentStorage()

    const result = await storage.listLinks({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'issue',
      resourceId: 'iss_1',
    })

    expect(result.error).toBeNull()
    expect(storageMocks.list).toHaveBeenCalledWith(
      {
        app_id: '876-projects',
        resource_type: 'issue',
        resource_id: 'iss_1',
        relation: 'attachment',
      },
      {
        sourceAppId: '876-projects',
        actorOrgId: 'org_1',
      }
    )
    expect(callersOf(storageMocks.list)[0]).not.toHaveProperty('actorUserId')
  })

  it('forwards a real actor when the operator names one', async () => {
    const storage = createAttachmentStorage()

    await storage.listLinks({
      organizationId: 'org_1',
      actorUserId: 'usr_1',
      resourceType: 'comment',
      resourceId: 'cmt_1',
    })

    expect(callersOf(storageMocks.list)[0]).toMatchObject({
      sourceAppId: '876-projects',
      actorOrgId: 'org_1',
      actorUserId: 'usr_1',
    })
  })

  it('retrieves files without a fabricated user', async () => {
    const storage = createAttachmentStorage()

    const result = await storage.retrieveFile({
      organizationId: 'org_1',
      actorUserId: null,
      fileId: 'file_1',
    })

    expect(result.error).toBeNull()
    expect(storageMocks.retrieve).toHaveBeenCalledWith('file_1', {
      sourceAppId: '876-projects',
      actorOrgId: 'org_1',
    })
    expect(callersOf(storageMocks.retrieve)[0]).not.toHaveProperty(
      'actorUserId'
    )
  })

  it('mints read URLs without a fabricated user', async () => {
    const storage = createAttachmentStorage()

    await storage.readBytes({
      organizationId: 'org_1',
      actorUserId: null,
      fileId: 'file_1',
    })

    expect(storageMocks.createReadUrl).toHaveBeenCalledWith(
      'file_1',
      {
        sourceAppId: '876-projects',
        actorOrgId: 'org_1',
      },
      { expires_in: 60 }
    )
    expect(callersOf(storageMocks.createReadUrl)[0]).not.toHaveProperty(
      'actorUserId'
    )
  })

  it('never asserts actorUserId system on any request', async () => {
    const storage = createAttachmentStorage()

    await storage.listLinks({
      organizationId: 'org_1',
      actorUserId: null,
      resourceType: 'issue',
      resourceId: 'iss_1',
    })
    await storage.listLinks({
      organizationId: 'org_1',
      actorUserId: 'usr_1',
      resourceType: 'issue',
      resourceId: 'iss_1',
    })
    await storage.retrieveFile({
      organizationId: 'org_1',
      actorUserId: null,
      fileId: 'file_1',
    })
    await storage.readBytes({
      organizationId: 'org_1',
      actorUserId: null,
      fileId: 'file_1',
    })

    const callers = [
      ...callersOf(storageMocks.list),
      ...callersOf(storageMocks.retrieve),
      ...callersOf(storageMocks.createReadUrl),
    ]
    expect(callers.length).toBeGreaterThan(0)
    for (const caller of callers)
      expect(caller).not.toMatchObject({ actorUserId: 'system' })
  })
})
