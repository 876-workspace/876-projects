import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DOCS_MESSAGES,
  executionReportDocsSchema,
  reportDocs,
} from '@876/projects/contracts'

const prisma = vi.hoisted(() => ({
  repositoryChange: { findMany: vi.fn() },
  docsRequirementResolution: { findFirst: vi.fn(), upsert: vi.fn() },
  run: { findFirst: vi.fn() },
}))
const entities = vi.hoisted(() => ({ entityCheck: vi.fn() }))
vi.mock('../../../db/index.js', () => ({ prisma }))
vi.mock('../docs.requirements.entities.js', () => entities)
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: vi.fn(async () => ({ id: 'ten_1' })),
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: vi.fn(async () => ({ id: 'prj_1' })),
}))
vi.mock('../docs.policy.js', () => ({ resolveDocsPolicy: vi.fn() }))

const {
  docsCheckStatus,
  recordDocsException,
  runChangedPaths,
  runUnresolvedRequiredChanges,
} = await import('../docs.duties.js')

beforeEach(() => vi.clearAllMocks())

describe('documentation duties (D10)', () => {
  it('reads a Run’s changed paths and returns required changes without a draft', async () => {
    prisma.repositoryChange.findMany.mockResolvedValue([
      { changedPaths: [{ path: 'b.ts' }, { path: 'a.ts' }] },
      { changedPaths: [{ path: 'a.ts' }, 'junk'] },
    ])
    expect(await runChangedPaths('ten_1', 'run_1')).toEqual(['a.ts', 'b.ts'])
    entities.entityCheck.mockResolvedValue({
      requiredChanges: [
        { entityKey: 'sdk-method:pkg/issues.create', satisfied: false },
        { entityKey: 'type:pkg/Issue', satisfied: true },
      ],
    })
    expect(
      await runUnresolvedRequiredChanges({
        tenantId: 'ten_1',
        projectId: 'prj_1',
        runId: 'run_1',
        depth: 'standard',
        gate: 'contracts',
      })
    ).toEqual(['sdk-method:pkg/issues.create'])
  })

  it('records an exception with who granted it', async () => {
    prisma.run.findFirst.mockResolvedValue({ id: 'run_1' })
    const result = await recordDocsException('org_1', 'prj_1', 'run_1', {
      reason: '  Internal-only change; docs follow next release.  ',
      recordedBy: 'user_1',
    })
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      reason: 'Internal-only change; docs follow next release.',
      recordedBy: 'user_1',
    })
    expect(prisma.docsRequirementResolution.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          requirementId: 'docs-exception',
          tier: 'contract',
          recordedBy: 'user_1',
        }),
      })
    )
  })

  it('refuses an exception for a Run outside the project', async () => {
    prisma.run.findFirst.mockResolvedValue(null)
    const result = await recordDocsException('org_1', 'prj_1', 'run_x', {
      reason: 'Some reason that is long enough.',
      recordedBy: null,
    })
    expect(result.error?.code).toBe('projects/run-not-found')
  })

  it('reports docs status on the pull request: strict fails, required is neutral, advisory says nothing', () => {
    const unresolved = ['sdk-method:pkg/issues.create']
    expect(
      docsCheckStatus({ enforcement: 'strict', unresolved, exception: null })
    ).toEqual({
      state: 'failure',
      description: '1 changed contract without a docs draft.',
    })
    expect(
      docsCheckStatus({ enforcement: 'required', unresolved, exception: null })
        ?.state
    ).toBe('neutral')
    expect(
      docsCheckStatus({ enforcement: 'advisory', unresolved, exception: null })
    ).toBeNull()
    expect(
      docsCheckStatus({
        enforcement: 'strict',
        unresolved,
        exception: {
          reason: 'Approved by docs owner.',
          recordedBy: 'u',
          recordedAt: 1,
        },
      })?.state
    ).toBe('success')
  })

  it('says the code stays merged when completion waits for docs', () => {
    expect(DOCS_MESSAGES.contractBlocker).toContain('The code stays merged')
  })
})

describe('execution report docs receipts (D10)', () => {
  it('validates receipts, unresolved changes and the recovery path', () => {
    const docs = executionReportDocsSchema.parse({
      receipts: [{ pageId: 'dpg_1', revisionId: 'drv_1', status: 'draft' }],
      unresolved: [
        { entityKey: 'type:pkg/Issue', reason: 'No source comment.' },
      ],
      recoveryPath: '.876/docs-drafts/run_1',
    })
    expect(reportDocs({ other: 1, docs })).toEqual(docs)
    expect(reportDocs({ docs: { receipts: [{ pageId: '' }] } })).toBeNull()
    expect(reportDocs(null)).toBeNull()
  })
})
