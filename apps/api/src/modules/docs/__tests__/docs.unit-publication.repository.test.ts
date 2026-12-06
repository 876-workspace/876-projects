import { beforeEach, expect, it, vi } from 'vitest'
import type { DocsApplyPatchInput } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  apply: vi.fn(),
  publish: vi.fn(),
  tx: {
    $executeRaw: vi.fn(),
    projectSource: { findMany: vi.fn(async () => []) },
    docsPage: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: { OR?: Array<{ id?: string }> }
        }): Promise<{
          id: string
          key?: string
          structureVersion?: number
          archivedAt?: Date | null
        } | null> => ({
          id: where.OR?.[0]?.id ?? 'page',
          key: where.OR?.[0]?.id ?? 'page',
          structureVersion: 1,
          archivedAt: null,
        })
      ),
      findUniqueOrThrow: vi.fn(async () => ({ entityId: null })),
    },
    docsSection: { findMany: vi.fn(async () => []) },
    docsRevision: {
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
    docsPublicationBatch: {
      findUnique: vi.fn(
        async (): Promise<{
          requestFingerprint: string
          result: unknown
        } | null> => null
      ),
      create: vi.fn(),
    },
  },
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    $transaction: async (fn: (tx: unknown) => unknown) => fn(mocks.tx),
  },
}))
vi.mock('../docs.apply.js', () => ({ applyPatch: mocks.apply }))
vi.mock('../docs.revisions.repository.js', async () => ({
  ...(await vi.importActual('../docs.revisions.repository.js')),
  publishRevision: mocks.publish,
}))
vi.mock('../docs.hierarchy.repository.js', () => ({
  lockDocsHierarchy: vi.fn(),
  canReparentPage: vi.fn(async () => true),
}))
vi.mock('../docs.publication.repository.js', async () => ({
  ...(await vi.importActual('../docs.publication.repository.js')),
  resolvePublicationTx: vi.fn(async () => ({
    boundary: 'workspace-observation',
    revision: null,
    evidence: { boundary: 'workspace-observation' },
  })),
}))
import { publishBatch } from '../docs.unit-publication.repository.js'

const source = {
  key: 'docs-units',
  rootPath: null,
  vcs: null,
  worktree: null,
  trust: 'client-observed' as const,
  observedAt: 1,
}
const patches: DocsApplyPatchInput[] = ['one', 'two'].map((pageRef) => ({
  operation: 'patch',
  pageRef,
  sections: [
    {
      key: 'purpose',
      title: 'Purpose',
      order: 0,
      owner: 'authored',
      bodyMarkdown: 'Describes the current software.',
      contentFormat: 'markdown',
      expectedVersion: null,
      provenance: {
        origin: 'code-derived',
        trust: 'client-observed',
        sources: [{ path: 'src/file.ts' }],
        verifiedAt: 1,
        scope: 'area',
        reviewState: 'unreviewed',
      },
    },
  ],
  expectedStructureVersion: 1,
  runId: null,
  draftedBy: { kind: 'execution', id: null },
}))
type Draft = {
  id: string
  pageId: string
  state: string
  awaitingApproval: boolean
}
let revisions: Draft[]
beforeEach(() => {
  vi.clearAllMocks()
  revisions = []
  mocks.tx.docsRevision.findMany.mockImplementation(async ({ where }) =>
    revisions.filter(
      (r) => r.pageId === where.page.OR[0].id && r.awaitingApproval
    )
  )
  mocks.apply.mockImplementation(async (_org, _project, patch) => {
    const revision = {
      id: `revision-${revisions.length}`,
      pageId: patch.pageRef,
      state: 'draft',
      awaitingApproval: false,
    }
    revisions.push(revision)
    return {
      data: {
        operation: 'patch',
        pageId: patch.pageRef,
        revisionId: revision.id,
      },
      error: null,
    }
  })
  mocks.tx.docsRevision.update.mockImplementation(async ({ where, data }) =>
    Object.assign(
      revisions.find((r) => r.id === where.id)!,
      data
    )
  )
  mocks.tx.docsRevision.updateMany.mockImplementation(
    async ({ where, data }) => {
      Object.assign(
        revisions.find((r) => r.id === where.id)!,
        data
      )
      return { count: 1 }
    }
  )
  mocks.tx.docsRevision.findFirst.mockImplementation(async ({ where }) =>
    revisions.find((r) => r.id === where.id)
  )
  mocks.publish.mockResolvedValue({})
})
function write(approvalEnabled: boolean) {
  const input = { batchId: 'batch', source, patches }
  return publishBatch('org', 'tenant', 'project', input, 'fingerprint', {
    approvalEnabled,
    prepare: async () => input,
    finalize: async () => ({ published: [] }),
  })
}
it('publishes both staged units when approval is off', async () => {
  await write(false)
  expect(mocks.publish).toHaveBeenCalledTimes(2)
  expect(revisions.every((r) => !r.awaitingApproval)).toBe(true)
})
it('rejects two units targeting the same page before staging', async () => {
  const input = {
    batchId: 'duplicate',
    source,
    patches: [patches[0]!, patches[0]!],
  }
  await expect(
    publishBatch('org', 'tenant', 'project', input, 'fingerprint', {
      approvalEnabled: true,
      prepare: async () => input,
      finalize: async () => ({ published: [] }),
    })
  ).rejects.toThrow('Batch targets must resolve to distinct Project pages.')
  expect(mocks.apply).not.toHaveBeenCalled()
})
it('safely refuses to replay an old stored result without publishing again', async () => {
  mocks.tx.docsPublicationBatch.findUnique.mockResolvedValueOnce({
    requestFingerprint: 'fingerprint',
    result: {
      replayed: false,
      published: [{ unitKey: 'one', pageId: 'page', status: 'draft' }],
      errors: [],
    },
  })
  await expect(write(false)).rejects.toThrow(/already processed.*inspect/i)
  expect(mocks.apply).not.toHaveBeenCalled()
  expect(mocks.publish).not.toHaveBeenCalled()
  expect(mocks.tx.docsPublicationBatch.create).not.toHaveBeenCalled()
})
it('replays a current stored result without publishing again', async () => {
  const result = {
    replayed: false,
    published: [
      {
        unitKey: 'one',
        pageId: 'page',
        revisionId: 'revision',
        status: 'published',
        missingFields: [],
        findings: [],
      },
    ],
    errors: [],
  }
  mocks.tx.docsPublicationBatch.findUnique.mockResolvedValueOnce({
    requestFingerprint: 'fingerprint',
    result,
  })
  await expect(write(false)).resolves.toEqual({ ...result, replayed: true })
  expect(mocks.apply).not.toHaveBeenCalled()
  expect(mocks.publish).not.toHaveBeenCalled()
})
it('stages approval revisions without publishing and replaces pending content on a second write', async () => {
  await write(true)
  expect(mocks.publish).not.toHaveBeenCalled()
  expect(revisions.filter((r) => r.awaitingApproval)).toHaveLength(2)
  await write(true)
  expect(revisions.filter((r) => r.awaitingApproval)).toHaveLength(2)
  expect(revisions.filter((r) => r.state === 'discarded')).toHaveLength(2)
  expect(mocks.publish).not.toHaveBeenCalled()
  for (const pageId of ['one', 'two'])
    expect(
      revisions.filter((r) => r.pageId === pageId && r.awaitingApproval)
    ).toHaveLength(1)
})

it('rejects unit publication targeting an archived pageRef or archived createPage key', async () => {
  mocks.tx.docsPage.findFirst.mockResolvedValueOnce({
    id: 'one',
    key: 'one',
    structureVersion: 1,
    archivedAt: new Date('2026-11-18T18:20:00.000Z'),
  })
  await expect(write(false)).rejects.toThrow(/archived/i)
  expect(mocks.apply).not.toHaveBeenCalled()

  const createInput = {
    batchId: 'batch-create-archived',
    source,
    patches: [
      {
        operation: 'patch' as const,
        createPage: {
          key: 'unit-archived',
          title: 'Archived unit',
          summary: 'Archived summary',
          mode: 'reference' as const,
          audience: 'developer' as const,
          visibility: 'internal' as const,
        },
        sections: patches[0]!.sections,
        runId: null,
        draftedBy: { kind: 'execution' as const, id: null },
      },
    ],
  }
  mocks.tx.docsPage.findFirst.mockResolvedValueOnce({
    id: 'dpg_archived',
    archivedAt: new Date('2026-11-18T18:20:00.000Z'),
  })
  await expect(
    publishBatch('org', 'tenant', 'project', createInput, 'fp-create', {
      approvalEnabled: false,
      prepare: async () => createInput,
      finalize: async () => ({ published: [] }),
    })
  ).rejects.toThrow(/archived/i)
  expect(mocks.apply).not.toHaveBeenCalled()
})
