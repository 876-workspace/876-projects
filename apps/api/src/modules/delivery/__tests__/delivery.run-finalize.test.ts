import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getError } from '../../../http/errors.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  updateRun: vi.fn(),
  completeRun: vi.fn(),
  importPlanningFolder: vi.fn(),
  findPlanBySourceRef: vi.fn(),
  listPlanDocuments: vi.fn(),
  listDecisionsByRun: vi.fn(),
  listDecisionsByScope: vi.fn(),
  listRunChangedPaths: vi.fn(),
  listExecutionsByRun: vi.fn(),
  listRuntimeBindingsByExecutionIds: vi.fn(),
  findCleanupReceipt: vi.fn(),
  retrieveCleanupReceipt: vi.fn(),
  upsertCleanupReceipt: vi.fn(),
  recordCommit: vi.fn(),
  resolveChangeRepository: vi.fn(),
  findRunPullRequest: vi.fn(),
  devLinksList: vi.fn(),
  devLinksCreate: vi.fn(),
  reconcilePullRequest: vi.fn(),
  getStoredPullRequest: vi.fn(),
  listPullRequestFiles: vi.fn(),
  checkUnits: vi.fn(),
  withRunTransaction: vi.fn(),
  withRunCompletionWrite: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveRunFinalization: vi.fn(),
  transitionForDelivery: vi.fn(),
  docsDebtForRun: vi.fn(),
  appendOutboxEvent: vi.fn(),
  cascadeRunCompletedSafely: vi.fn(),
  advanceForDeliverySafely: vi.fn(),
  cascadeGoalStatusForIssueSafely: vi.fn(),
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
  updateRun: mocks.updateRun,
  completeRun: mocks.completeRun,
  assertRunMutable: (run: { status: string }) =>
    ['completed', 'failed', 'canceled'].includes(run.status)
      ? getError('projects/run-immutable')
      : null,
}))

vi.mock('../delivery.plan-import.js', () => ({
  importPlanningFolder: mocks.importPlanningFolder,
}))

vi.mock('../../plans/index.js', () => ({
  findPlanBySourceRef: mocks.findPlanBySourceRef,
}))

vi.mock('../../plans/plans.service.js', () => ({
  listPlanDocuments: mocks.listPlanDocuments,
}))

vi.mock('../delivery.repository.js', () => ({
  listDecisionsByRun: mocks.listDecisionsByRun,
  listDecisionsByScope: mocks.listDecisionsByScope,
  listRunChangedPaths: mocks.listRunChangedPaths,
  listExecutionsByRun: mocks.listExecutionsByRun,
  listRuntimeBindingsByExecutionIds: mocks.listRuntimeBindingsByExecutionIds,
  findCleanupReceipt: mocks.findCleanupReceipt,
  retrieveCleanupReceipt: mocks.retrieveCleanupReceipt,
  upsertCleanupReceipt: mocks.upsertCleanupReceipt,
  retrieveExecution: mocks.retrieveExecution,
  retrieveRunFinalization: mocks.retrieveRunFinalization,
  listOpenRunPlanWork: async () => ({ briefs: [], phases: [] }),
  withRunTransaction: mocks.withRunTransaction,
  withRunCompletionWrite: mocks.withRunCompletionWrite,
}))

vi.mock('../../issues/index.js', () => ({
  createIssueTransaction: (tx: unknown) => tx,
  transitionForDelivery: mocks.transitionForDelivery,
  advanceForDeliverySafely: mocks.advanceForDeliverySafely,
}))

vi.mock('../../docs/index.js', () => ({
  docsDebtForRun: mocks.docsDebtForRun,
}))

vi.mock('../../automation/index.js', () => ({
  appendOutboxEvent: mocks.appendOutboxEvent,
}))

vi.mock('../delivery.status-cascade.js', () => ({
  cascadeRunCompletedSafely: mocks.cascadeRunCompletedSafely,
  cascadeGoalStatusForIssueSafely: mocks.cascadeGoalStatusForIssueSafely,
}))

vi.mock('../delivery.attribution.js', () => ({
  recordCommit: mocks.recordCommit,
  resolveChangeRepository: mocks.resolveChangeRepository,
}))

vi.mock('../../development-links/development-links.service.js', () => ({
  canonicalExternalId: (kind: string, url: string) => {
    const m = /\/pull\/(\d+)$/.exec(url)
    return kind === 'pull-request' && m ? m[1]! : null
  },
  findRunPullRequest: mocks.findRunPullRequest,
  list: mocks.devLinksList,
  create: mocks.devLinksCreate,
}))

vi.mock('../../code/code.service.js', () => ({
  reconcilePullRequest: mocks.reconcilePullRequest,
  getStoredPullRequest: mocks.getStoredPullRequest,
  listPullRequestFiles: mocks.listPullRequestFiles,
}))

vi.mock('../../docs/docs.units.js', () => ({
  checkUnits: mocks.checkUnits,
}))

import { withRunCompletionWrite as realWithRunCompletionWrite } from '../delivery.finalization-repository.js'
import { completeRun as realCompleteRun } from '../delivery.finalization-service.js'
import { finalizeRun } from '../delivery.run-finalize.js'

const ORG_ID = 'org_1'
const TENANT_ID = 'ten_1'
const RUN_ID = 'imprun_1'
const PROJECT_ID = 'prj_1'
const ISSUE_ID = 'iss_1'

function makeRun(overrides: Record<string, unknown> = {}) {
  return {
    id: RUN_ID,
    tenantId: TENANT_ID,
    projectId: PROJECT_ID,
    issueId: ISSUE_ID,
    planId: 'plan_1',
    status: 'verifying',
    ...overrides,
  }
}

describe('delivery.run-finalize', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: TENANT_ID },
      error: null,
    })
    mocks.resolveRun.mockResolvedValue({ data: makeRun(), error: null })
    mocks.advanceForDeliverySafely.mockResolvedValue([])
    mocks.updateRun.mockImplementation(
      async (_orgId: string, _runId: string, body: { status?: string }) => ({
        data: makeRun({ status: body.status ?? 'verifying' }),
        error: null,
      })
    )
    mocks.completeRun.mockResolvedValue({
      data: makeRun({ status: 'completed', result: 'completed' }),
      error: null,
    })
    mocks.importPlanningFolder.mockResolvedValue({
      data: {
        planId: 'plan_1',
        runId: RUN_ID,
        issueId: ISSUE_ID,
        items: [
          { path: 'plan.md', kind: 'plan', action: 'unchanged', id: 'plan_1' },
        ],
        problems: [],
        documents: { created: 0, updated: 0, unchanged: 0, notUploaded: [] },
        skippedTools: false,
      },
      error: null,
    })
    mocks.findPlanBySourceRef.mockResolvedValue({ id: 'plan_1' })
    mocks.listPlanDocuments.mockResolvedValue({
      data: { data: [] },
      error: null,
    })
    mocks.listDecisionsByRun.mockResolvedValue([])
    mocks.listDecisionsByScope.mockResolvedValue([
      {
        id: 'dec_1',
        number: 1,
        sourceRef: 'decision:prj_1:my-plan/D01',
      },
    ])
    mocks.listRunChangedPaths.mockResolvedValue([
      { path: 'apps/api/src/index.ts', status: 'modified' },
    ])
    mocks.listExecutionsByRun.mockResolvedValue([
      {
        id: 'agex_root',
        runId: RUN_ID,
        parentExecutionId: null,
        status: 'running',
      },
      {
        id: 'agex_child_1',
        runId: RUN_ID,
        parentExecutionId: 'agex_root',
        status: 'running',
      },
      {
        id: 'agex_child_done',
        runId: RUN_ID,
        parentExecutionId: 'agex_root',
        status: 'completed',
      },
    ])
    mocks.listRuntimeBindingsByExecutionIds.mockResolvedValue([
      {
        executionId: 'agex_child_1',
        authority: 'projects',
        runtimeStatus: 'running',
      },
    ])
    mocks.findCleanupReceipt.mockResolvedValue(null)
    mocks.upsertCleanupReceipt.mockImplementation(async (params) => ({
      ...params,
      createdAt: params.now,
      updatedAt: params.now,
    }))
    mocks.recordCommit.mockResolvedValue({ data: { id: 'chg_1' }, error: null })
    mocks.resolveChangeRepository.mockResolvedValue({ id: 'repo_1' })
    mocks.findRunPullRequest.mockResolvedValue(null)
    mocks.devLinksList.mockResolvedValue({ data: [], error: null })
    mocks.devLinksCreate.mockResolvedValue({
      data: { id: 'dl_1', state: 'open' },
      error: null,
    })
    mocks.reconcilePullRequest.mockResolvedValue({
      data: { state: 'merged' },
      error: null,
    })
    mocks.getStoredPullRequest.mockResolvedValue({
      data: null,
      error: getError('projects/github-pull-request-not-found'),
    })
    mocks.listPullRequestFiles.mockResolvedValue({
      data: { files: [] },
      error: null,
    })
    mocks.checkUnits.mockResolvedValue({
      data: { requirements: [], rejected: [] },
      error: null,
    })
  })

  it('runs server-side steps 1-4 and 9 in order, returns clientWork 5-8, and updates the same receipt idempotently on re-run', async () => {
    const input = {
      plan: {
        folder: 'my-plan',
        files: [
          { path: 'plan.md', content: '# My Plan\n\nRun: imprun_1' },
          {
            path: 'decisions/D01-choice.md',
            content:
              '---\nid: D01\nstatus: accepted\n---\n# D01: Choice\n\n## Decision\n\nDo X.',
          },
        ],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
      commits: [
        {
          sha: 'abcdef1234567',
          parentSha: null,
          committedAt: 1700000000,
          remoteUrl: 'https://github.com/876/repo.git',
          paths: [
            { path: 'apps/api/src/index.ts', status: 'modified' as const },
          ],
        },
      ],
    }

    const first = await finalizeRun(ORG_ID, RUN_ID, input)
    expect(first.error).toBeNull()
    expect(first.data?.prState).toBe('merged')
    expect(mocks.advanceForDeliverySafely).toHaveBeenCalledWith(
      ORG_ID,
      [expect.any(String)],
      'done',
      { type: 'system', id: 'run-finalize' }
    )
    expect(first.data?.steps.map((s) => s.name)).toEqual([
      'plan-import',
      'decisions',
      'links',
      'docs-check',
      'children',
      'worktrees',
      'temp',
      'plan-folder',
      'receipt',
    ])
    expect(
      first.data?.steps.slice(0, 4).every((s) => s.status === 'done')
    ).toBe(true)
    expect(first.data?.steps[8]?.status).toBe('done')
    expect(first.data?.clientWork).toEqual([
      {
        step: 'children',
        runId: RUN_ID,
        openChildExecutionIds: ['agex_child_1'],
        nonOwnedOpenChildExecutionIds: [],
        allExecutionIds: ['agex_root', 'agex_child_1', 'agex_child_done'],
      },
      {
        step: 'worktrees',
        runId: RUN_ID,
        executionIds: ['agex_root', 'agex_child_1', 'agex_child_done'],
      },
      {
        step: 'temp',
        runId: RUN_ID,
        executionIds: ['agex_root', 'agex_child_1', 'agex_child_done'],
      },
      {
        step: 'plan-folder',
        runId: RUN_ID,
        folder: 'plans/my-plan',
        shouldRemove: true,
        prState: 'merged',
        removePlanFolder: false,
        blockedReason: null,
      },
    ])

    const receiptId = first.data?.receipt?.id
    expect(receiptId).toMatch(/^rcr_/)

    // Re-running finalize updates the exact same receipt ID and drops stale remaining entries
    mocks.findCleanupReceipt.mockResolvedValue({
      id: receiptId!,
      tenantId: TENANT_ID,
      runId: RUN_ID,
      steps: [],
      remaining: ['/worktrees/previously-dirty'],
      recovery: 'old recovery',
      createdAt: 100n,
      updatedAt: 100n,
    })

    const second = await finalizeRun(ORG_ID, RUN_ID, input)
    expect(second.error).toBeNull()
    expect(second.data?.receipt?.id).toBe(receiptId)
    expect(second.data?.remaining).toEqual([])
  })

  it('performs no mutations in dryRun mode (no commit write, no dev link write, no reconcile, no noImpact write, no receipt write)', async () => {
    mocks.getStoredPullRequest.mockResolvedValue({
      data: { state: 'open' },
      error: null,
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
      commits: [
        {
          sha: 'abcdef1234567',
          committedAt: 1700000000,
          paths: [{ path: 'apps/api/src/index.ts', status: 'modified' }],
        },
      ],
      noImpact: [
        { path: 'apps/api/src/index.ts', reason: 'Internal refactor' },
      ],
      dryRun: true,
    })

    expect(result.error).toBeNull()
    expect(result.data?.dryRun).toBe(true)
    expect(result.data?.prState).toBe('open')
    expect(result.data?.receipt).toBeNull()
    expect(mocks.recordCommit).not.toHaveBeenCalled()
    expect(mocks.devLinksCreate).not.toHaveBeenCalled()
    expect(mocks.reconcilePullRequest).not.toHaveBeenCalled()
    expect(mocks.upsertCleanupReceipt).not.toHaveBeenCalled()
    // checkUnits is called without noImpact writes during dryRun, and non-deleted statuses are omitted
    expect(mocks.checkUnits).toHaveBeenCalledWith(
      ORG_ID,
      PROJECT_ID,
      expect.objectContaining({
        paths: [{ path: 'apps/api/src/index.ts' }],
        runId: RUN_ID,
      })
    )
    expect(mocks.checkUnits).toHaveBeenCalledWith(
      ORG_ID,
      PROJECT_ID,
      expect.not.objectContaining({ noImpact: expect.anything() })
    )
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({ shouldRemove: false, prState: 'open' })
  })

  it('fails decisions step and blocks plan-folder deletion when a decisions/D*.md file is missing as a Decision record', async () => {
    mocks.listDecisionsByScope.mockResolvedValue([])

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [
          { path: 'plan.md', content: '# My Plan' },
          {
            path: 'decisions/D02-missing.md',
            content:
              '---\nid: D02\nstatus: accepted\n---\n# D02: Missing\n\n## Decision\n\nBody.',
          },
        ],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
    })

    expect(result.error).toBeNull()
    expect(result.data?.steps.find((s) => s.name === 'decisions')?.status).toBe(
      'failed'
    )
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({
      shouldRemove: false,
      blockedReason:
        'plan-import or decisions failed; refusing to delete plan folder',
    })
    expect(result.data?.recovery).toContain('decisions')
  })

  it('fails docs-check when open requirements or rejected no-impact reasons exist', async () => {
    mocks.checkUnits.mockResolvedValue({
      data: {
        requirements: [{ id: 'req_1', status: 'open' }],
        rejected: [
          { path: 'apps/api/src/index.ts', message: 'Invalid reason' },
        ],
      },
      error: null,
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {})
    expect(result.error).toBeNull()
    const docsStep = result.data?.steps.find((s) => s.name === 'docs-check')
    expect(docsStep?.status).toBe('failed')
    expect(docsStep?.detail).toContain('1 open')
    expect(docsStep?.detail).toContain('1 rejected')
  })

  it('never assumes a PR is merged when reconcile returns open or github is not connected', async () => {
    mocks.reconcilePullRequest.mockResolvedValue({
      data: null,
      error: getError('projects/github-repository-not-connected'),
    })
    mocks.devLinksCreate.mockResolvedValue({
      data: { id: 'dl_1', state: null },
      error: null,
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/99',
    })

    expect(result.error).toBeNull()
    expect(result.data?.prState).toBeNull()
    expect(result.data?.steps.find((s) => s.name === 'links')?.status).toBe(
      'done'
    )
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({
      shouldRemove: false,
      prState: null,
    })
  })

  it('separates externally launched open children into nonOwnedOpenChildExecutionIds and remaining', async () => {
    mocks.listExecutionsByRun.mockResolvedValue([
      {
        id: 'agex_root',
        runId: RUN_ID,
        parentExecutionId: null,
        status: 'running',
      },
      {
        id: 'agex_owned',
        runId: RUN_ID,
        parentExecutionId: 'agex_root',
        status: 'running',
      },
      {
        id: 'agex_t3',
        runId: RUN_ID,
        parentExecutionId: 'agex_root',
        status: 'running',
      },
    ])
    mocks.listRuntimeBindingsByExecutionIds.mockResolvedValue([
      {
        executionId: 'agex_owned',
        authority: 'projects',
        runtimeStatus: 'running',
      },
      {
        executionId: 'agex_t3',
        authority: 'external',
        runtimeStatus: 'running',
      },
    ])

    const result = await finalizeRun(ORG_ID, RUN_ID, {})
    expect(result.error).toBeNull()
    expect(result.data?.clientWork.find((w) => w.step === 'children')).toEqual({
      step: 'children',
      runId: RUN_ID,
      openChildExecutionIds: ['agex_owned'],
      nonOwnedOpenChildExecutionIds: ['agex_t3'],
      allExecutionIds: ['agex_root', 'agex_owned', 'agex_t3'],
    })
    expect(result.data?.remaining).toContain('execution:agex_t3')
  })

  it('skips plan-import cleanly when re-running finalize on an already-completed Run with its own immutable plan', async () => {
    mocks.resolveRun.mockResolvedValue({
      data: makeRun({ status: 'completed', planId: 'plan_1' }),
      error: null,
    })
    mocks.importPlanningFolder.mockResolvedValue({
      data: null,
      error: getError('plan/completed'),
    })
    mocks.findPlanBySourceRef.mockResolvedValue({ id: 'plan_1' })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
    })

    expect(result.error).toBeNull()
    expect(
      result.data?.steps.find((s) => s.name === 'plan-import')?.status
    ).toBe('skipped')
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({ shouldRemove: true, blockedReason: null })
  })

  it('fails plan-import and blocks plan-folder deletion when given a DIFFERENT completed run plan folder', async () => {
    mocks.resolveRun.mockResolvedValue({
      data: makeRun({ status: 'completed', planId: 'plan_1' }),
      error: null,
    })
    mocks.importPlanningFolder.mockResolvedValue({
      data: null,
      error: getError('plan/completed'),
    })
    mocks.findPlanBySourceRef.mockResolvedValue({ id: 'plan_other' })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'other-plan',
        files: [{ path: 'plan.md', content: '# Other Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
    })

    expect(result.error).toBeNull()
    expect(
      result.data?.steps.find((s) => s.name === 'plan-import')?.status
    ).toBe('failed')
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({ shouldRemove: false })
  })

  it('refuses plan-folder deletion when PR state is stored merged with no repo (not reconciled)', async () => {
    mocks.findRunPullRequest.mockResolvedValue({
      url: 'https://github.com/876/repo/pull/42',
      repositoryId: null,
      state: 'merged',
    })
    mocks.resolveChangeRepository.mockResolvedValue(null)

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
    })

    expect(result.error).toBeNull()
    expect(mocks.reconcilePullRequest).not.toHaveBeenCalled()
    expect(result.data?.prState).toBe('merged')
    expect(
      result.data?.steps.find((s) => s.name === 'links')?.detail
    ).toContain('PR state: merged (stored, not reconciled)')
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({
      shouldRemove: false,
      prState: 'merged',
    })
  })

  it('allows plan-folder deletion only when code.reconcile confirms merged, and keeps folder when reconcile returns open', async () => {
    mocks.reconcilePullRequest.mockResolvedValueOnce({
      data: { state: 'merged' },
      error: null,
    })

    const mergedRes = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
    })

    expect(mergedRes.error).toBeNull()
    expect(
      mergedRes.data?.steps.find((s) => s.name === 'links')?.detail
    ).toContain('PR state: merged (reconciled)')
    expect(
      mergedRes.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({ shouldRemove: true, prState: 'merged' })

    mocks.reconcilePullRequest.mockResolvedValueOnce({
      data: { state: 'open' },
      error: null,
    })

    const openRes = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
    })

    expect(openRes.error).toBeNull()
    expect(openRes.data?.prState).toBe('open')
    expect(
      openRes.data?.steps.find((s) => s.name === 'links')?.detail
    ).toContain('PR state: open (reconciled)')
    expect(
      openRes.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({ shouldRemove: false, prState: 'open' })
  })

  it('does not delete plan-folder on stored merged fallback after reconcile error and ignores issue PR links with runId null', async () => {
    mocks.reconcilePullRequest.mockResolvedValue({
      data: null,
      error: getError('projects/github-repository-not-connected'),
    })
    mocks.getStoredPullRequest.mockResolvedValue({
      data: { state: 'merged' },
      error: null,
    })

    const fallbackRes = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
    })

    expect(fallbackRes.error).toBeNull()
    expect(fallbackRes.data?.prState).toBe('merged')
    expect(
      fallbackRes.data?.steps.find((s) => s.name === 'links')?.detail
    ).toContain('PR state: merged (stored, not reconciled)')
    expect(
      fallbackRes.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({ shouldRemove: false, prState: 'merged' })

    // Issue-level PR link with runId: null must NOT be treated as belonging to this Run
    mocks.findRunPullRequest.mockResolvedValue(null)
    mocks.devLinksList.mockResolvedValue({
      data: [
        {
          kind: 'pull-request',
          runId: null,
          url: 'https://github.com/876/repo/pull/77',
          repositoryId: 'repo_1',
          state: 'merged',
        },
      ],
      error: null,
    })
    mocks.reconcilePullRequest.mockClear()

    const unlinkedRes = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
    })

    expect(unlinkedRes.error).toBeNull()
    expect(unlinkedRes.data?.prState).toBeNull()
    expect(mocks.reconcilePullRequest).not.toHaveBeenCalled()
    expect(
      unlinkedRes.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({ shouldRemove: false, prState: null })
  })

  it('N06: fails plan-import and blocks plan-folder deletion when a Run pins plan A and the folder resolves to plan B', async () => {
    mocks.resolveRun.mockResolvedValue({
      data: makeRun({ planId: 'plan_A' }),
      error: null,
    })
    mocks.importPlanningFolder.mockResolvedValue({
      data: {
        planId: 'plan_B',
        runId: RUN_ID,
        issueId: ISSUE_ID,
        items: [
          { path: 'plan.md', kind: 'plan', action: 'unchanged', id: 'plan_B' },
        ],
        problems: [],
        documents: { created: 0, updated: 0, unchanged: 0, notUploaded: [] },
        skippedTools: false,
      },
      error: null,
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'plan-b',
        files: [{ path: 'plan.md', content: '# Plan B' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
    })

    expect(result.error).toBeNull()
    expect(mocks.importPlanningFolder).toHaveBeenCalledWith(
      ORG_ID,
      PROJECT_ID,
      expect.objectContaining({
        folder: 'plan-b',
        expectRunId: RUN_ID,
        expectPlanId: 'plan_A',
      })
    )
    expect(result.data?.steps.find((s) => s.name === 'plan-import')).toEqual({
      name: 'plan-import',
      status: 'failed',
      detail: "plan folder belongs to plan plan_B, not the Run's plan",
    })
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({
      shouldRemove: false,
      blockedReason:
        'plan-import or decisions failed; refusing to delete plan folder',
    })
    // Must keep checking decisions against plan_A, NOT plan_B
    expect(mocks.listDecisionsByScope).toHaveBeenCalledWith(TENANT_ID, {
      planId: 'plan_A',
    })
  })

  it('unmerged PR + proposed Run writes no receipt, refuses plan-folder removal even with removePlanFolder: true, and returns a clear blocker', async () => {
    mocks.resolveRun.mockResolvedValue({
      data: makeRun({ status: 'proposed' }),
      error: null,
    })
    mocks.reconcilePullRequest.mockResolvedValue({
      data: { state: 'open' },
      error: null,
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/42',
      removePlanFolder: true,
    })

    expect(result.error).toBeNull()
    expect(result.data?.prState).toBe('open')
    expect(result.data?.receipt).toBeNull()
    expect(mocks.updateRun).not.toHaveBeenCalled()
    expect(mocks.completeRun).not.toHaveBeenCalled()
    expect(mocks.upsertCleanupReceipt).not.toHaveBeenCalled()
    const receiptStep = result.data?.steps.find((s) => s.name === 'receipt')
    expect(receiptStep?.status).toBe('failed')
    expect(receiptStep?.detail).toContain('proposed')
    expect(receiptStep?.detail).toContain('not completed')
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({
      shouldRemove: false,
      removePlanFolder: true,
      blockedReason: expect.stringContaining('not completed'),
    })
    expect(result.data?.recovery).toContain('receipt')
  })

  it('merged PR drives a proposed Run through lifecycle to completed with PR in completionSummary, allows folder removal, and writes receipt', async () => {
    mocks.resolveRun.mockResolvedValue({
      data: makeRun({ status: 'proposed', createdByUserId: 'usr_1' }),
      error: null,
    })
    mocks.listExecutionsByRun.mockResolvedValue([])
    mocks.reconcilePullRequest.mockResolvedValue({
      data: { state: 'merged' },
      error: null,
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/979',
    })

    expect(result.error).toBeNull()
    expect(mocks.updateRun.mock.calls.map((c) => c[2])).toEqual([
      { status: 'planning' },
      { status: 'ready' },
      { status: 'implementing' },
      { status: 'verifying' },
    ])
    expect(mocks.completeRun).toHaveBeenCalledWith(
      ORG_ID,
      RUN_ID,
      {
        result: 'completed',
        completionSummary: expect.stringContaining(
          'https://github.com/876/repo/pull/979'
        ),
      },
      null,
      false,
      undefined,
      true
    )
    expect(result.data?.receipt?.id).toMatch(/^rcr_/)
    expect(mocks.upsertCleanupReceipt).toHaveBeenCalledTimes(1)
    expect(result.data?.steps.find((s) => s.name === 'receipt')?.status).toBe(
      'done'
    )
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({
      shouldRemove: true,
      blockedReason: null,
    })
  })

  it('refuses receipt and plan-folder removal when completeRun fails with a completion blocker even on merged PR and removePlanFolder: true', async () => {
    mocks.resolveRun.mockResolvedValue({
      data: makeRun({ status: 'verifying' }),
      error: null,
    })
    mocks.reconcilePullRequest.mockResolvedValue({
      data: { state: 'merged' },
      error: null,
    })
    mocks.completeRun.mockResolvedValue({
      data: null,
      error: getError('projects/completion-blocked', {
        blockers: [{ kind: 'criteria', ids: ['crit_1'] }],
      }),
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/979',
      removePlanFolder: true,
    })

    expect(result.error).toBeNull()
    expect(result.data?.receipt).toBeNull()
    expect(mocks.upsertCleanupReceipt).not.toHaveBeenCalled()
    expect(result.data?.steps.find((s) => s.name === 'receipt')).toMatchObject({
      status: 'failed',
      detail: expect.stringContaining('criteria: crit_1'),
    })
    expect(
      result.data?.clientWork.find((w) => w.step === 'plan-folder')
    ).toMatchObject({
      shouldRemove: false,
      blockedReason: expect.stringContaining('criteria: crit_1'),
    })
  })

  it('records actorType system and no actorUserId when finalizing with no running root execution', async () => {
    const nowSec = 1_700_000_000n
    const fullRun = {
      id: RUN_ID,
      tenantId: TENANT_ID,
      projectId: PROJECT_ID,
      issueId: ISSUE_ID,
      number: 1,
      title: 'Merged PR Run',
      status: 'verifying',
      strategy: 'direct',
      baseBranch: null,
      workingBranch: null,
      targets: [],
      startedAt: nowSec,
      completedAt: null,
      createdByUserId: 'usr_creator',
      sourceRef: null,
      planId: 'plan_1',
      planRevisionId: null,
      harnessSessionId: null,
      executionPattern: 'orchestrated',
      baseRevision: null,
      result: null,
      completionSummary: null,
      docsStatus: null,
      trackingPolicySnapshot: null,
      reconciledAt: null,
      reconciledByExecutionId: null,
      reconciliationSourceRef: null,
      documentationEvidence: null,
      createdAt: nowSec,
      updatedAt: nowSec,
    }
    mocks.resolveRun.mockResolvedValue({ data: fullRun, error: null })
    mocks.listExecutionsByRun.mockResolvedValue([])
    mocks.reconcilePullRequest.mockResolvedValue({
      data: { state: 'merged' },
      error: null,
    })
    mocks.docsDebtForRun.mockResolvedValue({
      blocked: 0,
      oldestBlockedAt: null,
    })
    mocks.transitionForDelivery.mockResolvedValue({
      data: { id: ISSUE_ID, status: 'done' },
      error: null,
    })
    mocks.appendOutboxEvent.mockResolvedValue(undefined)
    mocks.cascadeRunCompletedSafely.mockResolvedValue(undefined)

    const recordedDeliveryEvents: Array<Record<string, unknown>> = []
    const recordedActivityEvents: Array<Record<string, unknown>> = []
    const fakeTx = {
      issue: {
        findFirst: vi.fn().mockResolvedValue({
          id: ISSUE_ID,
          status: 'in-progress',
        }),
      },
      run: {
        count: vi.fn().mockResolvedValue(0),
        update: vi.fn().mockImplementation(async ({ data }) => ({
          ...fullRun,
          ...data,
        })),
      },
      verification: { findMany: vi.fn().mockResolvedValue([]) },
      issueAcceptanceCriterion: { findMany: vi.fn().mockResolvedValue([]) },
      execution: {
        findMany: vi.fn().mockResolvedValue([]),
        findFirst: vi.fn().mockResolvedValue(null),
        updateManyAndReturn: vi.fn().mockResolvedValue([]),
      },
      runStep: {
        findMany: vi.fn().mockResolvedValue([]),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      runTaskAttempt: { findMany: vi.fn().mockResolvedValue([]) },
      projectDevelopmentPolicy: { findFirst: vi.fn().mockResolvedValue(null) },
      deliveryEvent: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          recordedDeliveryEvents.push(data)
          return data
        }),
      },
      activityEvent: {
        create: vi.fn().mockImplementation(async ({ data }) => {
          recordedActivityEvents.push(data)
          return data
        }),
      },
    }
    mocks.withRunCompletionWrite.mockImplementation(realWithRunCompletionWrite)
    mocks.withRunTransaction.mockImplementation(
      async (
        _tenantId: string,
        _runId: string,
        op: (tx: typeof fakeTx, run: typeof fullRun) => Promise<unknown>
      ) => op(fakeTx, fullRun)
    )
    mocks.completeRun.mockImplementation(realCompleteRun)

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      plan: {
        folder: 'my-plan',
        files: [{ path: 'plan.md', content: '# My Plan' }],
      },
      prUrl: 'https://github.com/876/repo/pull/979',
    })

    expect(result.error).toBeNull()
    expect(result.data?.receipt?.id).toMatch(/^rcr_/)
    expect(recordedDeliveryEvents.length).toBeGreaterThanOrEqual(2)
    for (const event of recordedDeliveryEvents) {
      expect(event.actorType).toBe('system')
      expect(event.actorUserId).toBeNull()
      expect(event.actorExecutionId).toBeNull()
    }
    const finalizedEvent = recordedDeliveryEvents.find(
      (event) => event.eventType === 'delivery.finalized'
    )
    expect(finalizedEvent).toBeDefined()
    expect(finalizedEvent?.metadata).toMatchObject({
      finalizerType: 'system',
      humanUserId: null,
      finalizingExecutionId: null,
    })
    expect(recordedActivityEvents).toContainEqual(
      expect.objectContaining({
        entityType: 'run',
        entityId: RUN_ID,
        actorType: 'system',
        actorId: null,
        eventType: 'run.status_changed',
        metadata: expect.objectContaining({ to: 'completed' }),
      })
    )
    expect(mocks.transitionForDelivery).toHaveBeenCalledWith(
      ORG_ID,
      ISSUE_ID,
      'completed',
      fakeTx,
      null
    )

    // Without systemActor (default false), unattributed completion still fails
    const unattributed = await realCompleteRun(ORG_ID, RUN_ID, {
      result: 'completed',
      completionSummary: 'Missing actor.',
    })
    expect(unattributed.error?.code).toBe('projects/execution-required')
  })

  it('resolves any linked repository from prUrl and records squash-merge commit and PR changed paths when input.commits is empty', async () => {
    mocks.listRunChangedPaths.mockResolvedValue([])
    // Existing link on a DIFFERENT repo must not hijack input.prUrl's repository resolution
    mocks.findRunPullRequest.mockResolvedValue({
      url: 'https://github.com/876-workspace/876-projects/pull/12',
      repositoryId: 'repo_projects',
      state: 'open',
    })
    mocks.resolveChangeRepository.mockResolvedValue({ id: 'repo_876' })
    mocks.reconcilePullRequest.mockResolvedValue({
      data: {
        state: 'merged',
        mergeCommitSha: '3b19b1ef81234567890abcdef1234567890abcde',
        mergedAt: 1700001234,
      },
      error: null,
    })
    mocks.listPullRequestFiles.mockResolvedValue({
      data: {
        files: [
          {
            filename: 'apps/core/src/handler.ts',
            status: 'modified',
            additions: 12,
            deletions: 4,
            previousFilename: null,
          },
          {
            filename: 'apps/core/src/new-helper.ts',
            status: 'added',
            additions: 30,
            deletions: 0,
            previousFilename: null,
          },
          {
            filename: 'apps/core/src/old.ts',
            status: 'removed',
            additions: 0,
            deletions: 10,
            previousFilename: null,
          },
        ],
      },
      error: null,
    })

    const result = await finalizeRun(ORG_ID, RUN_ID, {
      prUrl: 'https://github.com/876-workspace/876/pull/1093',
    })

    expect(result.error).toBeNull()
    expect(mocks.resolveChangeRepository).toHaveBeenCalledWith(
      TENANT_ID,
      PROJECT_ID,
      { remoteUrl: 'https://github.com/876-workspace/876' }
    )
    expect(mocks.devLinksCreate).toHaveBeenCalledWith(ORG_ID, ISSUE_ID, {
      kind: 'pull-request',
      url: 'https://github.com/876-workspace/876/pull/1093',
      runId: RUN_ID,
      repositoryId: 'repo_876',
    })
    expect(mocks.reconcilePullRequest).toHaveBeenCalledWith(
      ORG_ID,
      'repo_876',
      1093
    )
    expect(mocks.listPullRequestFiles).toHaveBeenCalledWith(
      ORG_ID,
      'repo_876',
      1093
    )
    expect(mocks.recordCommit).toHaveBeenCalledWith(ORG_ID, RUN_ID, {
      repositoryId: 'repo_876',
      sha: '3b19b1ef81234567890abcdef1234567890abcde',
      parentSha: null,
      committedAt: 1700001234,
      paths: [
        { path: 'apps/core/src/handler.ts', status: 'modified' },
        { path: 'apps/core/src/new-helper.ts', status: 'added' },
        { path: 'apps/core/src/old.ts', status: 'deleted' },
      ],
    })
    expect(result.data?.prState).toBe('merged')
    expect(
      result.data?.steps.find((s) => s.name === 'links')?.detail
    ).toContain('Commits linked: 1; PR state: merged (reconciled)')
    expect(mocks.checkUnits).toHaveBeenCalledWith(
      ORG_ID,
      PROJECT_ID,
      expect.objectContaining({
        repositoryId: 'repo_876',
        paths: [
          { path: 'apps/core/src/handler.ts' },
          { path: 'apps/core/src/new-helper.ts' },
          { path: 'apps/core/src/old.ts', status: 'deleted' },
        ],
      })
    )
  })
})
