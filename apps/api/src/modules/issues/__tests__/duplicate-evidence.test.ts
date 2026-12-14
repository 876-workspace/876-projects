import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { IssueTeamIdentity } from '../issue-team-authorization.js'
import type { DuplicateEvidenceApply } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  issue: vi.fn(),
  canEdit: vi.fn(),
  canRead: vi.fn(),
  relation: vi.fn(),
  legacy: vi.fn(),
  requestLinks: vi.fn(),
  customerRequests: vi.fn(),
  evidence: vi.fn(),
  create: vi.fn(),
  audit: vi.fn(),
  getLock: vi.fn(),
  txn: vi.fn(),
}))
const client = {
  issueRelation: { findFirst: mocks.relation },
  attachmentLink: { findMany: mocks.legacy },
  changeOrderIssue: { findMany: mocks.requestLinks },
  clientRequest: { findMany: mocks.customerRequests },
  duplicateEvidenceReference: {
    findMany: mocks.evidence,
    createMany: mocks.create,
  },
}
vi.mock('../../../db/index.js', () => ({ prisma: client }))
vi.mock('../issue-team-authorization.js', () => ({
  canBulkEditIssue: mocks.canEdit,
}))
vi.mock('../issues.service.js', () => ({ resolveIssue: mocks.issue }))
vi.mock('../issues.repository.js', () => ({ transaction: mocks.txn }))
const service = await import('../duplicate-evidence.service.js')

const source = {
  id: 'iss_src',
  identifier: 'PROJECT-2',
  projectId: 'p1',
  teamId: 'team1',
  deletedAt: null,
  archivedAt: null,
  clientVisible: false,
}
const target = { ...source, id: 'iss_dest', identifier: 'PROJECT-1' }
const viewer = {
  identity: { tenantId: 'tenant1' } as IssueTeamIdentity,
  userId: 'user1',
  customers: true,
  canRead: mocks.canRead,
}
const selection: DuplicateEvidenceApply = {
  canonicalIssueRef: target.id,
  selection: [
    { kind: 'storage-file', referenceId: 'file_1' },
    { kind: 'storage-file', referenceId: 'file_1' },
    { kind: 'attachment-link', referenceId: 'link_1' },
    { kind: 'customer-request', referenceId: 'request_1' },
    { kind: 'customer-request', referenceId: 'not_allowed' },
  ],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.issue.mockImplementation(async (_tenant, id) =>
    id === source.id ? source : id === target.id ? target : null
  )
  mocks.getLock.mockImplementation(async (_tenant, id) =>
    id === source.id ? source : target
  )
  mocks.txn.mockImplementation(async (fn) =>
    fn({
      transactionClient: client,
      retrieveIssueForUpdate: mocks.getLock,
      createEvent: mocks.audit,
    })
  )
  mocks.relation.mockResolvedValue({ id: 'duplicate_1' })
  mocks.canEdit.mockResolvedValue(true)
  mocks.canRead.mockResolvedValue(true)
  mocks.legacy.mockImplementation(async ({ where }) =>
    where.issueId === source.id
      ? [
          {
            id: 'link_1',
            url: 'https://example.test/original',
            name: 'Original link',
          },
        ]
      : []
  )
  mocks.requestLinks.mockImplementation(async ({ where }) =>
    where.issueId === source.id ? [{ changeOrderId: 'change_1' }] : []
  )
  mocks.customerRequests.mockResolvedValue([{ id: 'request_1', number: 11 }])
  mocks.create.mockImplementation(async ({ data }) => ({ count: data.length }))
  mocks.evidence.mockResolvedValue([
    {
      sourceIssueId: source.id,
      kind: 'attachment-link',
      referenceId: 'link_1',
    },
    { sourceIssueId: source.id, kind: 'storage-file', referenceId: 'file_1' },
    {
      sourceIssueId: source.id,
      kind: 'customer-request',
      referenceId: 'request_1',
    },
  ])
})

describe('duplicate evidence references', () => {
  it('previews authorized reference names without mutating either Issue or reading unsafe targets', async () => {
    const result = await service.previewEvidence(viewer, source.id, target.id)
    expect(result.data).toMatchObject({
      canConsolidate: true,
      marked: true,
      items: [
        {
          kind: 'attachment-link',
          referenceId: 'link_1',
          name: 'Original link',
        },
        {
          kind: 'customer-request',
          referenceId: 'request_1',
          name: 'Customer request #11',
        },
      ],
    })
    expect(mocks.create).not.toHaveBeenCalled()
    mocks.canEdit.mockImplementation(
      async (_identity, issue) => issue.id !== target.id
    )
    expect(
      (await service.previewEvidence(viewer, source.id, target.id)).error?.code
    ).toBe('projects/issue-not-found')
  })
  it('requires the directed duplicate relation and never writes into a wider audience', async () => {
    mocks.relation.mockResolvedValueOnce(null)
    expect(
      (await service.consolidateEvidence(viewer, source.id, selection)).error
        ?.code
    ).toBe('projects/duplicate-evidence-relation-required')
    mocks.getLock.mockImplementation(async (_tenant, id) =>
      id === source.id ? source : { ...target, clientVisible: true }
    )
    expect(
      (await service.consolidateEvidence(viewer, source.id, selection)).error
        ?.code
    ).toBe('projects/duplicate-evidence-scope')
    expect(mocks.create).not.toHaveBeenCalled()
  })
  it('stores only references, skips unavailable evidence, and audits the original source once', async () => {
    const result = await service.consolidateEvidence(
      viewer,
      source.id,
      selection
    )
    expect(result.data).toMatchObject({
      added: 3,
      alreadyPresent: 1,
      skipped: [{ kind: 'customer-request', referenceId: 'not_allowed' }],
    })
    const write = mocks.create.mock.calls[0]![0]
    expect(write.skipDuplicates).toBe(true)
    expect(
      write.data.map((row: { sourceIssueId: string }) => row.sourceIssueId)
    ).toEqual([source.id, source.id, source.id])
    expect(write.data[1]).not.toHaveProperty('url')
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({
        issueId: target.id,
        type: 'duplicate-evidence-added',
        actorUserId: viewer.userId,
      })
    )
    mocks.create.mockResolvedValueOnce({ count: 0 })
    expect(
      (await service.consolidateEvidence(viewer, source.id, selection)).data
        ?.alreadyPresent
    ).toBe(4)
    expect(mocks.audit).toHaveBeenCalledTimes(1)
  })
  it('does not return cached source data when access or the duplicate relationship disappears', async () => {
    const result = await service.readConsolidatedEvidence(
      { ...viewer, customers: false },
      target.id
    )
    expect(result.data?.map((item) => item.kind)).toEqual([
      'attachment-link',
      'storage-file',
    ])
    mocks.canRead.mockImplementation(async (id) => id === target.id)
    expect(
      (await service.readConsolidatedEvidence(viewer, target.id)).data
    ).toEqual([])
    mocks.canRead.mockResolvedValue(true)
    mocks.relation.mockResolvedValue(null)
    expect(
      (await service.readConsolidatedEvidence(viewer, target.id)).data
    ).toEqual([])
  })
})
