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
  resolveIssue: vi.fn(),
  listGoalLabels: vi.fn(),
  endOpenRunSessions: vi.fn(),
  listBriefsByRun: vi.fn(),
  listStepsByRun: vi.fn(),
  listBriefPhaseIssueIds: vi.fn(),
  listLiveBriefExecutions: vi.fn(),
  listSupersededPlanIds: vi.fn(),
  updateBrief: vi.fn(),
  addBriefNote: vi.fn(),
  cascadeBriefTerminalSafely: vi.fn(),
  readRunCompletionState: vi.fn(),
  retrieveDecisionApproval: vi.fn(),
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
  listSupersededPlanIds: mocks.listSupersededPlanIds,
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
  withRunTransaction: mocks.withRunTransaction,
  withRunCompletionWrite: mocks.withRunCompletionWrite,
  listBriefsByRun: mocks.listBriefsByRun,
  listStepsByRun: mocks.listStepsByRun,
  listBriefPhaseIssueIds: mocks.listBriefPhaseIssueIds,
  listLiveBriefExecutions: mocks.listLiveBriefExecutions,
  updateBrief: mocks.updateBrief,
}))

vi.mock('../delivery.plan-service.js', () => ({
  addBriefNote: mocks.addBriefNote,
}))

vi.mock('../delivery.policy-repository.js', () => ({
  retrieveDecisionApproval: mocks.retrieveDecisionApproval,
}))

vi.mock('../delivery.finalization-repository.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readRunCompletionState: mocks.readRunCompletionState,
}))

// The run-tasks barrel reaches the delivery barrel again, which would bind the
// finalize modules to the finalization repository before it is mocked.
vi.mock('../../run-tasks/index.js', async () => ({
  canonicalTaskAttempts: (
    await vi.importActual<
      typeof import('../../run-tasks/run-task.identity.js')
    >('../../run-tasks/run-task.identity.js')
  ).canonicalTaskAttempts,
}))

vi.mock('../../issues/index.js', () => ({
  createIssueTransaction: (tx: unknown) => tx,
  transitionForDelivery: mocks.transitionForDelivery,
  advanceForDeliverySafely: mocks.advanceForDeliverySafely,
  resolveIssue: mocks.resolveIssue,
}))

vi.mock('../delivery.run-closeout.repository.js', () => ({
  listGoalLabels: mocks.listGoalLabels,
  endOpenRunSessions: mocks.endOpenRunSessions,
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
  cascadeBriefTerminalSafely: mocks.cascadeBriefTerminalSafely,
}))

vi.mock('../delivery.attribution.js', () => ({
  recordCommit: mocks.recordCommit,
  // Records one at a time through the same mock, as the batch does in order.
  recordCommits: async (
    organizationId: string,
    runId: string,
    bodies: unknown[]
  ) => {
    let recorded = 0
    for (const body of bodies) {
      const res = await mocks.recordCommit(organizationId, runId, body)
      if (res.error) return { recorded, error: res.error }
      recorded++
    }
    return { recorded, error: null }
  },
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

import {
  resolveResultCompletionBlockers,
  type RunCompletionState,
} from '../delivery.completion.js'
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
    mocks.advanceForDeliverySafely.mockImplementation(
      async (_orgId: string, refs: string[]) =>
        refs.map(() => ({ moved: true, from: 'in-review', to: 'done' }))
    )
    mocks.resolveIssue.mockResolvedValue(null)
    mocks.listGoalLabels.mockResolvedValue([])
    mocks.endOpenRunSessions.mockResolvedValue([])
    mocks.listBriefsByRun.mockResolvedValue([])
    mocks.listStepsByRun.mockResolvedValue([])
    mocks.listBriefPhaseIssueIds.mockResolvedValue([])
    mocks.listLiveBriefExecutions.mockResolvedValue([])
    mocks.listSupersededPlanIds.mockResolvedValue([])
    mocks.cascadeBriefTerminalSafely.mockResolvedValue({
      stepUpdated: true,
      phaseUpdated: true,
    })
    mocks.addBriefNote.mockResolvedValue({ data: { id: 'note' }, error: null })
    mocks.readRunCompletionState.mockResolvedValue(null)
    mocks.retrieveDecisionApproval.mockResolvedValue(null)
    mocks.cascadeGoalStatusForIssueSafely.mockResolvedValue(null)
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
      'issues',
      'goals',
      'sessions',
      'children',
      'worktrees',
      'temp',
      'plan-folder',
      'receipt',
    ])
    expect(
      first.data?.steps.slice(0, 4).every((s) => s.status === 'done')
    ).toBe(true)
    expect(first.data?.steps.find((s) => s.name === 'receipt')?.status).toBe(
      'done'
    )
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
      detail:
        'This plan folder belongs to a different Plan than the one on the Run. Pass the folder of the Run’s Plan with --plan.',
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

  it.each([null, 'cancelled', 'failed'])(
    'finalizes with root status %s',
    async (rootStatus) => {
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
          findFirst: vi
            .fn()
            .mockResolvedValue(
              rootStatus
                ? { id: 'agex_root', status: rootStatus, role: 'orchestrator' }
                : null
            ),
          updateManyAndReturn: vi.fn().mockResolvedValue([]),
        },
        executionReport: {
          aggregate: vi.fn().mockResolvedValue({ _max: { sequence: null } }),
          create: vi.fn().mockResolvedValue({}),
        },
        runStep: {
          findMany: vi.fn().mockResolvedValue([]),
          updateMany: vi.fn().mockResolvedValue({ count: 0 }),
        },
        runTaskAttempt: { findMany: vi.fn().mockResolvedValue([]) },
        brief: { findMany: vi.fn().mockResolvedValue([]) },
        projectDevelopmentPolicy: {
          findFirst: vi.fn().mockResolvedValue(null),
        },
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
      mocks.withRunCompletionWrite.mockImplementation(
        realWithRunCompletionWrite
      )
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
      expect(
        recordedDeliveryEvents.every(
          (event) => typeof event.eventType === 'string'
        )
      ).toBe(true)
      if (rootStatus) {
        expect(recordedDeliveryEvents).toContainEqual(
          expect.objectContaining({
            id: 'devt_finalize_agex_root',
            eventType:
              rootStatus === 'cancelled'
                ? 'execution.canceled'
                : 'execution.failed',
          })
        )
      }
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
    }
  )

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

  describe('closing out a merged pull request', () => {
    const PR_URL = 'https://github.com/876/repo/pull/99'
    const evidence = {
      prUrl: PR_URL,
      state: 'merged' as const,
      mergeCommitSha: '3b19b1ef81234567890abcdef1234567890abcde',
      mergedAt: 1700001234,
      source: 'client-gh' as const,
    }
    const issues: Record<
      string,
      {
        id: string
        identifier: string
        goalId: string | null
        deletedAt: null
        category: 'open' | 'completed' | 'canceled'
      }
    > = {}

    beforeEach(() => {
      const seed = (
        id: string,
        identifier: string,
        goalId: string | null,
        category: 'open' | 'completed' | 'canceled' = 'open'
      ) => {
        issues[id] = { id, identifier, goalId, deletedAt: null, category }
      }
      seed(ISSUE_ID, 'PROJ-1', 'ms_1')
      seed('iss_phase', 'PROJ-2', 'ms_1')
      seed('iss_named', 'INV-37', null)
      seed('iss_canceled', 'INV-41', null, 'canceled')
      mocks.resolveIssue.mockImplementation(
        async (_tenantId: string, ref: string) =>
          issues[ref] ??
          Object.values(issues).find((issue) => issue.identifier === ref) ??
          null
      )
      mocks.advanceForDeliverySafely.mockImplementation(
        async (_orgId: string, refs: string[]) =>
          refs.map((ref) =>
            issues[ref]?.category === 'open'
              ? { moved: true, from: 'in-review', to: 'done' }
              : { moved: false, reason: 'not-forward' }
          )
      )
      mocks.listGoalLabels.mockResolvedValue([{ id: 'ms_1', key: 'close-out' }])
      mocks.cascadeGoalStatusForIssueSafely.mockResolvedValue({
        updated: true,
        previousStatus: 'open',
        nextStatus: 'completed',
      })
      mocks.reconcilePullRequest.mockResolvedValue({
        data: null,
        error: getError('projects/github-repository-not-connected'),
      })
      mocks.resolveChangeRepository.mockResolvedValue(null)
      mocks.devLinksCreate.mockResolvedValue({
        data: { id: 'dl_1', state: null },
        error: null,
      })
      mocks.listExecutionsByRun.mockResolvedValue([])
    })

    const step = (
      result: Awaited<ReturnType<typeof finalizeRun>>,
      name: string
    ) => result.data?.steps.find((s) => s.name === name)

    it('accepts client merge evidence when no repository is registered', async () => {
      const prUrl = 'https://github.com/876-workspace/876/pull/1107'
      const mergeEvidence = { ...evidence, prUrl }
      mocks.recordCommit.mockResolvedValue({
        data: null,
        error: getError('projects/repository-not-found'),
      })
      mocks.devLinksCreate.mockResolvedValue({
        data: null,
        error: getError('projects/repository-not-found'),
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl,
        mergeEvidence,
        commits: [{ sha: evidence.mergeCommitSha, committedAt: 1, paths: [] }],
      })

      expect(mocks.devLinksCreate).toHaveBeenCalled()
      expect(mocks.reconcilePullRequest).not.toHaveBeenCalled()
      expect(result.data?.prState).toBe('merged')
      expect(step(result, 'links')?.status).toBe('done')
      expect(step(result, 'links')?.detail).toContain(
        `merged (client-gh, merge commit ${evidence.mergeCommitSha})`
      )
      expect(step(result, 'links')?.detail).toContain(
        'repository not registered; merge taken from GitHub evidence'
      )
      expect(step(result, 'issues')?.detail).toContain(
        'Merge confirmed by client-gh.'
      )
      expect(mocks.completeRun).toHaveBeenCalled()
      expect(mocks.advanceForDeliverySafely).toHaveBeenCalled()
      expect(step(result, 'receipt')?.status).toBe('done')
    })

    it('accepts merge evidence when a linked repository cannot be found', async () => {
      mocks.findRunPullRequest.mockResolvedValue({
        url: PR_URL,
        repositoryId: 'repo_missing',
        state: null,
      })
      mocks.recordCommit.mockResolvedValue({
        data: null,
        error: getError('projects/repository-not-found'),
      })
      mocks.devLinksCreate.mockResolvedValue({
        data: null,
        error: getError('projects/repository-not-found'),
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
        commits: [{ sha: evidence.mergeCommitSha, committedAt: 1, paths: [] }],
      })

      expect(mocks.devLinksCreate).toHaveBeenCalledWith(
        ORG_ID,
        ISSUE_ID,
        expect.objectContaining({ repositoryId: 'repo_missing' })
      )
      expect(step(result, 'links')?.status).toBe('done')
      expect(step(result, 'links')?.detail).toContain(
        'repository not registered'
      )
      expect(result.data?.prState).toBe('merged')
      expect(mocks.completeRun).toHaveBeenCalled()
    })

    it.each([
      undefined,
      { ...evidence, prUrl: 'https://github.com/other/repo/pull/1' },
    ])(
      'fails a missing repository link without matching merge evidence',
      async (mergeEvidence) => {
        mocks.devLinksCreate.mockResolvedValue({
          data: null,
          error: getError('projects/repository-not-found'),
        })

        const result = await finalizeRun(ORG_ID, RUN_ID, {
          prUrl: PR_URL,
          ...(mergeEvidence ? { mergeEvidence } : {}),
        })

        expect(step(result, 'links')).toMatchObject({
          status: 'failed',
          detail: `developmentLinks.create (projects/repository-not-found): ${getError('projects/repository-not-found').message}`,
        })
        expect(mocks.completeRun).not.toHaveBeenCalled()
        expect(mocks.advanceForDeliverySafely).not.toHaveBeenCalled()
      }
    )

    it('identifies a failing commit recording call and its error code', async () => {
      mocks.recordCommit.mockResolvedValue({
        data: null,
        error: getError('projects/repository-not-found'),
      })
      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        commits: [{ sha: evidence.mergeCommitSha, committedAt: 1, paths: [] }],
      })
      expect(step(result, 'links')).toMatchObject({
        status: 'failed',
        detail: `recordCommit (projects/repository-not-found): ${getError('projects/repository-not-found').message}`,
      })
    })

    it('accepts client merge evidence when the provider call fails', async () => {
      mocks.resolveChangeRepository.mockResolvedValue({ id: 'repo_1' })
      mocks.reconcilePullRequest.mockResolvedValue({
        data: null,
        error: getError('projects/internal-error'),
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
      })

      expect(result.data?.prState).toBe('merged')
      expect(step(result, 'links')?.status).toBe('done')
      expect(step(result, 'links')?.detail).toContain('reconcile unavailable')
    })

    it('lets GitHub reconcile override client evidence', async () => {
      mocks.resolveChangeRepository.mockResolvedValue({ id: 'repo_1' })
      mocks.reconcilePullRequest.mockResolvedValue({
        data: { state: 'open' },
        error: null,
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
      })

      expect(result.data?.prState).toBe('open')
      expect(step(result, 'issues')?.status).toBe('skipped')
      expect(step(result, 'sessions')?.status).toBe('skipped')
      expect(mocks.advanceForDeliverySafely).not.toHaveBeenCalled()
      expect(mocks.endOpenRunSessions).not.toHaveBeenCalled()
      expect(mocks.completeRun).not.toHaveBeenCalled()
    })

    it('ignores evidence for a different pull request', async () => {
      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: {
          ...evidence,
          prUrl: 'https://github.com/876/repo/pull/100',
        },
      })

      expect(result.data?.prState).toBeNull()
      expect(step(result, 'issues')?.detail).toContain('different pull request')
      expect(mocks.advanceForDeliverySafely).not.toHaveBeenCalled()
    })

    it('closes the Run and PR-named Issues and reports closed and unknown keys', async () => {
      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
        prTitle: 'Close out INV-37 and PROJ-1',
        // PROJ-2 is a phase Issue; it closes because the body names it.
        prBody: 'Also PROJ-2, INV-41 and NOPE-999. Not a key: proj-5.',
      })

      expect(mocks.advanceForDeliverySafely).toHaveBeenCalledWith(
        ORG_ID,
        [ISSUE_ID, 'iss_named', 'iss_phase', 'iss_canceled'],
        'done',
        { type: 'system', id: 'run-finalize' }
      )
      expect(step(result, 'issues')).toEqual({
        name: 'issues',
        status: 'done',
        detail:
          'Merge confirmed by client-gh. Moved to Done: PROJ-1, INV-37, PROJ-2; already closed: INV-41; unresolved: NOPE-999.',
      })
      expect(step(result, 'goals')?.detail).toContain('Completed: close-out')
      // Two Issues share one Goal, which is evaluated once.
      expect(mocks.cascadeGoalStatusForIssueSafely).toHaveBeenCalledTimes(1)
    })

    it('leaves open the Issues the pull request names as not delivered', async () => {
      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
        prTitle: 'Close out INV-37',
        prBody: '## Follow-up\n- PROJ-1\n- PROJ-2\n- NOPE-999',
      })

      expect(mocks.advanceForDeliverySafely).toHaveBeenCalledWith(
        ORG_ID,
        [ISSUE_ID, 'iss_named'],
        'done',
        { type: 'system', id: 'run-finalize' }
      )
      expect(step(result, 'issues')?.detail).toContain(
        'Left open (named as not delivered): PROJ-2, NOPE-999.'
      )
    })

    it('reports an Issue it could not close as a failed step', async () => {
      mocks.advanceForDeliverySafely.mockImplementation(
        async (_orgId: string, refs: string[]) =>
          refs.map(() => ({ moved: false, reason: 'error' }))
      )

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
        prTitle: 'PROJ-2',
      })

      expect(step(result, 'issues')?.status).toBe('failed')
      expect(step(result, 'issues')?.detail).toContain(
        'could not close: PROJ-1, PROJ-2'
      )
      expect(mocks.cascadeGoalStatusForIssueSafely).not.toHaveBeenCalled()
    })

    it('ends open sessions after the Issues close and keeps the finalizing root for completion', async () => {
      mocks.listExecutionsByRun.mockResolvedValue([
        {
          id: 'agex_root',
          runId: RUN_ID,
          parentExecutionId: null,
          status: 'running',
        },
        {
          id: 'agex_child',
          runId: RUN_ID,
          parentExecutionId: 'agex_root',
          status: 'running',
        },
      ])
      mocks.endOpenRunSessions.mockResolvedValueOnce(['agex_child'])

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
      })

      expect(mocks.endOpenRunSessions).toHaveBeenCalledTimes(1)
      expect(mocks.endOpenRunSessions).toHaveBeenCalledWith(
        TENANT_ID,
        RUN_ID,
        ['agex_root'],
        expect.any(BigInt)
      )
      expect(
        mocks.advanceForDeliverySafely.mock.invocationCallOrder[0]!
      ).toBeLessThan(mocks.endOpenRunSessions.mock.invocationCallOrder[0]!)
      expect(step(result, 'sessions')?.detail).toBe('Ended 2 open session(s).')
      expect(
        result.data?.clientWork.find((w) => w.step === 'children')
      ).toMatchObject({ openChildExecutionIds: ['agex_child'] })
    })

    it('ends the finalizing root too when the Run cannot be completed', async () => {
      mocks.listExecutionsByRun.mockResolvedValue([
        {
          id: 'agex_root',
          runId: RUN_ID,
          parentExecutionId: null,
          status: 'running',
        },
      ])
      mocks.completeRun.mockResolvedValue({
        data: null,
        error: getError('projects/completion-blocked'),
      })

      await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
      })

      expect(mocks.endOpenRunSessions).toHaveBeenLastCalledWith(
        TENANT_ID,
        RUN_ID,
        [],
        expect.any(BigInt)
      )
    })

    it('changes nothing in a dry run', async () => {
      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        mergeEvidence: evidence,
        prTitle: 'INV-37',
        dryRun: true,
      })

      expect(step(result, 'issues')?.detail).toContain(
        'Dry run: would close PROJ-1, INV-37'
      )
      expect(mocks.advanceForDeliverySafely).not.toHaveBeenCalled()
      expect(mocks.cascadeGoalStatusForIssueSafely).not.toHaveBeenCalled()
      expect(mocks.endOpenRunSessions).not.toHaveBeenCalled()
    })
  })

  const PR_URL = 'https://github.com/876/repo/pull/42'
  const merged = {
    prUrl: PR_URL,
    mergeEvidence: {
      prUrl: PR_URL,
      state: 'merged' as const,
      mergeCommitSha: 'abcdef1234567',
      mergedAt: 1700000000,
      source: 'client-gh' as const,
    },
  }

  const stepOf = (
    result: Awaited<ReturnType<typeof finalizeRun>>,
    name: string
  ) => result.data?.steps.find((s) => s.name === name)

  const openBrief = (key: string, extra: Record<string, unknown> = {}) => ({
    id: `brf_${key}`,
    key,
    title: `Brief ${key}`,
    runId: RUN_ID,
    stepId: `step_${key}`,
    phaseId: `phase_${key}`,
    status: 'ready',
    ...extra,
  })

  function useBriefs(
    briefs: ReturnType<typeof openBrief>[],
    phaseIssues: Record<string, string[]> = {}
  ) {
    mocks.listBriefsByRun.mockResolvedValue(briefs)
    mocks.listBriefPhaseIssueIds.mockImplementation(
      async (_tenantId: string, briefId: string) => phaseIssues[briefId] ?? []
    )
  }

  function useIssues(statuses: Record<string, string>) {
    mocks.resolveIssue.mockImplementation(
      async (_tenantId: string, ref: string) =>
        statuses[ref]
          ? {
              id: ref,
              identifier: ref,
              status: statuses[ref],
              deletedAt: null,
              goalId: null,
            }
          : null
    )
  }

  const completedBriefIds = () =>
    mocks.updateBrief.mock.calls
      .filter(([, body]) => body.status === 'completed')
      .map(([id]) => id)

  describe('Briefs a merge delivered', () => {
    beforeEach(() => {
      useIssues({ [ISSUE_ID]: 'in-review', iss_done: 'done', iss_open: 'todo' })
      useBriefs(
        [openBrief('A'), openBrief('B'), openBrief('C'), openBrief('D')],
        {
          brf_A: ['iss_done'],
          brf_B: [ISSUE_ID],
          brf_C: ['iss_open'],
        }
      )
    })

    it('completes Briefs whose phase Issue is Done or delivered, and lists the others with the command', async () => {
      const result = await finalizeRun(ORG_ID, RUN_ID, merged)

      expect(completedBriefIds()).toEqual(['brf_A', 'brf_B'])
      expect(mocks.cascadeBriefTerminalSafely).toHaveBeenCalledWith(
        TENANT_ID,
        'brf_A'
      )
      expect(mocks.addBriefNote).toHaveBeenCalledWith(
        ORG_ID,
        'brf_A',
        expect.objectContaining({
          bodyMarkdown: expect.stringContaining('merge'),
        })
      )
      const detail = stepOf(result, 'briefs')?.detail
      expect(detail).toContain(
        `eight76 run finalize --run ${RUN_ID} --complete-briefs C,D`
      )
    })

    it('completes a requested Brief without a phase Issue', async () => {
      await finalizeRun(ORG_ID, RUN_ID, { ...merged, completeBriefs: ['D'] })

      expect(completedBriefIds()).toContain('brf_D')
      expect(completedBriefIds()).not.toContain('brf_C')
    })

    it('never completes a Brief that has a live worker, even when requested', async () => {
      mocks.listLiveBriefExecutions.mockImplementation(
        async (_tenantId: string, briefId: string) =>
          briefId === 'brf_A' ? [{ id: 'agex_live' }] : []
      )

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        ...merged,
        completeBriefs: ['A'],
      })

      expect(completedBriefIds()).toEqual(['brf_B'])
      expect(stepOf(result, 'briefs')?.detail).toContain(
        'eight76 cancel agex_live'
      )
    })

    it('lists what would close in a dry run and writes nothing', async () => {
      const result = await finalizeRun(ORG_ID, RUN_ID, {
        ...merged,
        dryRun: true,
      })

      expect(mocks.updateBrief).not.toHaveBeenCalled()
      expect(mocks.addBriefNote).not.toHaveBeenCalled()
      expect(stepOf(result, 'briefs')?.detail).toContain('Would close: A, B')
    })

    it('closes nothing when the merge is not confirmed', async () => {
      mocks.getStoredPullRequest.mockResolvedValue({
        data: { state: 'open' },
        error: null,
      })

      await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        completeBriefs: ['D'],
        dryRun: true,
      })

      expect(mocks.updateBrief).not.toHaveBeenCalled()
    })

    it('lists held Briefs and never completes them', async () => {
      useBriefs([openBrief('A')], { brf_A: ['iss_done'] })
      mocks.listStepsByRun.mockResolvedValue([
        { id: 'step_A', status: 'held', title: 'Phase 1', sourceRef: null },
      ])

      const result = await finalizeRun(ORG_ID, RUN_ID, merged)

      expect(mocks.updateBrief).not.toHaveBeenCalled()
      expect(stepOf(result, 'briefs')?.detail).toContain('On hold: A')
    })
  })

  describe('completion blockers', () => {
    const state = (overrides: Record<string, unknown> = {}) => ({
      run: { id: RUN_ID, status: 'verifying', docsDebt: undefined },
      checks: [],
      criteria: [],
      executions: [],
      steps: [],
      policy: null,
      briefs: [{ id: 'brf_D', status: 'ready' }],
      reports: [],
      taskAttempts: [],
      docsEnabled: false,
      ...overrides,
    })

    it('names the real blockers of a merged pull request in a dry run', async () => {
      useBriefs([openBrief('D')])
      mocks.readRunCompletionState.mockResolvedValue(state())

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        ...merged,
        dryRun: true,
      })

      const detail = stepOf(result, 'receipt')?.detail
      expect(detail).not.toContain('not merged')
      expect(detail).toContain(
        `eight76 run finalize --run ${RUN_ID} --complete-briefs D`
      )
      expect(mocks.completeRun).not.toHaveBeenCalled()
    })

    it('says a merged pull request would complete the Run when nothing blocks', async () => {
      mocks.readRunCompletionState.mockResolvedValue(
        state({
          briefs: [],
          executions: [
            { id: 'agex_root', parentExecutionId: null, status: 'running' },
          ],
        })
      )

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        ...merged,
        dryRun: true,
      })

      expect(stepOf(result, 'receipt')?.detail).toContain(
        'would complete the Run'
      )
    })

    it('names each blocker with the command that clears it when completion is refused', async () => {
      mocks.readRunCompletionState.mockResolvedValue(
        state({
          briefs: [],
          criteria: [{ id: 'crit_1', status: 'pending' }],
          steps: [{ id: 'step_9', status: 'failed' }],
        })
      )
      mocks.completeRun.mockResolvedValue({
        data: null,
        error: getError('projects/run-immutable'),
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, merged)

      const detail = stepOf(result, 'receipt')?.detail
      expect(detail).toContain('criteria: crit_1')
      expect(detail).toContain('run_step')
      expect(detail).not.toContain('not merged')
    })

    it('says a pull request is not merged only when it is open or closed', async () => {
      mocks.getStoredPullRequest.mockResolvedValue({
        data: { state: 'open' },
        error: null,
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, {
        prUrl: PR_URL,
        dryRun: true,
      })

      expect(stepOf(result, 'receipt')?.detail).toContain('not merged')
    })
  })

  describe('Decision counts', () => {
    const decision = (number: number, status: string, planId = 'plan_1') => ({
      id: `dec_${planId}_${number}`,
      number,
      status,
      planId,
      title: `Choice ${number}`,
      sourceRef: `decision:prj_1:my-plan/D0${number}`,
    })

    it('counts by status and says how many need a person to approve', async () => {
      mocks.listDecisionsByScope.mockResolvedValue([
        decision(1, 'accepted'),
        decision(2, 'proposed'),
        decision(3, 'proposed'),
      ])
      mocks.retrieveDecisionApproval.mockResolvedValue('human')

      const result = await finalizeRun(ORG_ID, RUN_ID, merged)

      const detail = stepOf(result, 'decisions')?.detail
      expect(detail).toContain('1 accepted, 2 proposed')
      expect(detail).toContain('2 need your approval')
      expect(detail).toContain('Decisions page')
      expect(detail).not.toContain('Confirmed')
    })

    it('does not count proposed Decisions of a superseded Plan as open', async () => {
      mocks.listDecisionsByRun.mockResolvedValue([
        decision(7, 'proposed', 'plan_old'),
        decision(8, 'proposed', 'plan_old'),
      ])
      mocks.listDecisionsByScope.mockResolvedValue([decision(1, 'accepted')])
      mocks.listSupersededPlanIds.mockResolvedValue(['plan_old'])
      mocks.retrieveDecisionApproval.mockResolvedValue('human')

      const result = await finalizeRun(ORG_ID, RUN_ID, merged)

      const detail = stepOf(result, 'decisions')?.detail
      expect(detail).toContain('1 accepted')
      expect(detail).not.toContain('proposed')
      expect(detail).not.toContain('need your approval')
    })
  })

  describe('open documentation requirements', () => {
    const requirement = (n: number, tier = 'behaviour') => ({
      id: `req_${n}`,
      rule: 'route',
      tier,
      kind: 'endpoint',
      label: `Route ${n}`,
      requires: 'Write the page.',
      paths: [`apps/api/src/r${n}.ts`],
      suggestedUnitKey: `api:r${n}`,
      entityKey: null,
      status: 'open',
      reason: null,
    })

    it('lists the first 10 with page, file and call, and returns them all', async () => {
      mocks.checkUnits.mockResolvedValue({
        data: {
          requirements: Array.from({ length: 12 }, (_, i) =>
            requirement(i + 1)
          ),
          rejected: [
            { path: 'apps/api/src/index.ts', message: 'Give a real reason.' },
          ],
        },
        error: null,
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, merged)

      const detail = stepOf(result, 'docs-check')?.detail
      expect(detail).toContain('12 open')
      expect(detail).toContain('api:r10')
      expect(detail).not.toContain('api:r11')
      expect(detail).toContain('2 more')
      expect(detail).toContain('apps/api/src/r1.ts')
      expect(detail).toContain('docs.write')
      expect(detail).toContain('apps/api/src/index.ts: Give a real reason.')
      expect(result.data?.documentation?.open).toHaveLength(12)
      expect(result.data?.documentation?.rejected).toHaveLength(1)
    })

    it('offers no no-impact call for a contract requirement', async () => {
      mocks.checkUnits.mockResolvedValue({
        data: { requirements: [requirement(1, 'contract')], rejected: [] },
        error: null,
      })

      const result = await finalizeRun(ORG_ID, RUN_ID, merged)

      expect(stepOf(result, 'docs-check')?.detail).not.toContain('noImpact')
    })
  })

  it('CRM case: closes the delivered Briefs, lists the held ones, ignores superseded Decisions and completes the Run', async () => {
    const numbers = Array.from({ length: 13 }, (_, index) => index + 1)
    const keys = numbers.map((n) => `B${String(n).padStart(2, '0')}`)
    // The last three Briefs belong to the three held phases.
    const briefs = keys.map((key) => openBrief(key))
    const steps = keys.map((key, index) => ({
      id: `step_${key}`,
      status: index < 10 ? 'running' : 'held',
      title: `Phase ${index + 1}`,
      sourceRef: `phase_${key}`,
    }))
    mocks.listBriefsByRun.mockImplementation(async () => briefs)
    mocks.listStepsByRun.mockResolvedValue(steps)
    mocks.listBriefPhaseIssueIds.mockImplementation(
      async (_tenantId: string, briefId: string) =>
        keys.slice(0, 10).some((key) => briefId === `brf_${key}`)
          ? ['iss_done']
          : []
    )
    useIssues({ [ISSUE_ID]: 'in-review', iss_done: 'done' })
    mocks.updateBrief.mockImplementation(
      async (id: string, body: { status?: string }) => {
        const brief = briefs.find((item) => item.id === id)!
        if (body.status) brief.status = body.status
        return brief
      }
    )
    const oldDecisions = Array.from({ length: 17 }, (_, index) => ({
      id: `dec_old_${index + 1}`,
      number: index + 1,
      status: 'proposed',
      planId: 'plan_old',
      title: `Old choice ${index + 1}`,
      sourceRef: null,
    }))
    mocks.listDecisionsByRun.mockResolvedValue(oldDecisions)
    mocks.listDecisionsByScope.mockResolvedValue([
      {
        id: 'dec_new',
        number: 18,
        status: 'accepted',
        planId: 'plan_1',
        title: 'Current choice',
        sourceRef: 'decision:prj_1:my-plan/D01',
      },
    ])
    mocks.listSupersededPlanIds.mockResolvedValue(['plan_old'])
    mocks.retrieveDecisionApproval.mockResolvedValue('human')
    const completionState = (): RunCompletionState => ({
      run: { id: RUN_ID, strategy: 'direct', status: 'verifying' },
      checks: [],
      criteria: [],
      executions: [
        {
          id: 'agex_root',
          role: 'orchestrator',
          parentExecutionId: null,
          status: 'running',
        },
      ],
      steps,
      policy: null,
      briefs,
      reports: [],
      taskAttempts: [],
      docsEnabled: false,
    })
    mocks.readRunCompletionState.mockImplementation(async () =>
      completionState()
    )
    mocks.completeRun.mockImplementation(async () => {
      const blockers = resolveResultCompletionBlockers(
        completionState(),
        'completed',
        'agex_root'
      )
      return blockers.length
        ? {
            data: null,
            error: {
              ...getError('projects/run-immutable'),
              blockers,
            },
          }
        : {
            data: makeRun({ status: 'completed', result: 'completed' }),
            error: null,
          }
    })

    const preview = await finalizeRun(ORG_ID, RUN_ID, {
      ...merged,
      dryRun: true,
    })
    expect(stepOf(preview, 'receipt')?.detail).toContain(
      'would complete the Run'
    )
    expect(stepOf(preview, 'briefs')?.detail).toContain(
      `Would close: ${keys.slice(0, 10).join(', ')}.`
    )
    expect(mocks.updateBrief).not.toHaveBeenCalled()

    const result = await finalizeRun(ORG_ID, RUN_ID, merged)

    expect(completedBriefIds()).toEqual(
      keys.slice(0, 10).map((key) => `brf_${key}`)
    )
    expect(stepOf(result, 'briefs')?.detail).toContain(
      'On hold: B11, B12, B13.'
    )
    expect(stepOf(result, 'decisions')?.detail).toContain('1 accepted')
    expect(stepOf(result, 'decisions')?.detail).not.toContain('proposed')
    expect(stepOf(result, 'receipt')?.status).toBe('done')
    expect(result.data?.steps.filter((s) => s.status === 'failed')).toEqual([])
  })
})
