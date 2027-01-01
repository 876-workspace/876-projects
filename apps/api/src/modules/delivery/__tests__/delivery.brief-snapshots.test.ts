import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  // Repository mocks
  createBrief: vi.fn(),
  updateBrief: vi.fn(),
  retrieveBrief: vi.fn(),
  listBriefsByRun: vi.fn(),
  countBriefExecutions: vi.fn(),
  listLiveBriefExecutions: vi.fn(),
  listReferencesToTarget: vi.fn(),
  listDecisionsByScope: vi.fn(),
  retrieveDecision: vi.fn(),
  retrievePlanPhase: vi.fn(),
  retrieveExecution: vi.fn(),
  createExecution: vi.fn(),
  updateExecutionSnapshot: vi.fn(),
  listBriefExecutions: vi.fn(),
  findOpenExecutionByNativeRef: vi.fn(),
  retrieveRun: vi.fn(),
  listStepsByRun: vi.fn(),
  listDecisionsByRun: vi.fn(),
  listDependenciesByRun: vi.fn(),
  listCriteriaByIssue: vi.fn(),
  listChecksByRun: vi.fn(),
  listBriefAttemptSummaries: vi.fn(),

  // Preferences mock
  resolveForProject: vi.fn(),

  // Guidance mock
  modelGuidanceForExecution: vi.fn(),
  resolveGuidance: vi.fn(),

  // Providers mock
  getCapabilities: vi.fn(),

  // Delivery service mocks
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  validateExecution: vi.fn(),
  requireDeliveryEnabled: vi.fn(),

  // Docs, comments, issues
  briefDocsRequirements: vi.fn(),
  commentsList: vi.fn(),
  issueRetrieve: vi.fn(),
  latestFinalReportForBrief: vi.fn(),

  // Status cascade mocks
  findOpenDecisionBlockersForBrief: vi.fn(),
  cascadeBriefExecutionBoundSafely: vi.fn(),
}))

vi.mock('../delivery.takeover-repository.js', () => ({
  retrievePhase: vi.fn(async () => null),
  listIssueSummaries: vi.fn(async () => []),
}))
vi.mock('../delivery.repository.js', () => ({
  createBrief: mocks.createBrief,
  updateBrief: mocks.updateBrief,
  retrieveBrief: mocks.retrieveBrief,
  listBriefsByRun: mocks.listBriefsByRun,
  countBriefExecutions: mocks.countBriefExecutions,
  listLiveBriefExecutions: mocks.listLiveBriefExecutions,
  listReferencesToTarget: mocks.listReferencesToTarget,
  listDecisionsByScope: mocks.listDecisionsByScope,
  retrieveDecision: mocks.retrieveDecision,
  retrievePlanPhase: mocks.retrievePlanPhase,
  retrieveExecution: mocks.retrieveExecution,
  createExecution: mocks.createExecution,
  updateExecutionSnapshot: mocks.updateExecutionSnapshot,
  listBriefExecutions: mocks.listBriefExecutions,
  findOpenExecutionByNativeRef: mocks.findOpenExecutionByNativeRef,
  retrieveRun: mocks.retrieveRun,
  listStepsByRun: mocks.listStepsByRun,
  listDecisionsByRun: mocks.listDecisionsByRun,
  listDependenciesByRun: mocks.listDependenciesByRun,
  listCriteriaByIssue: mocks.listCriteriaByIssue,
  listChecksByRun: mocks.listChecksByRun,
  listBriefAttemptSummaries: mocks.listBriefAttemptSummaries,
  listBriefRevisions: async () => [],
  retrieveBriefRevision: async () => null,
  listBriefNotes: async () => [],
  listResumeNotes: async () => [],
  retrieveLatestReport: async () => null,
  hasLiveBriefAttemptInOtherRun: async () => false,
  hasBriefAttemptInRun: async () => false,
  isPlanCompleted: async () => false,
}))

vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
  validateExecution: mocks.validateExecution,
  requireDeliveryEnabled: mocks.requireDeliveryEnabled,
  assertRunMutable: () => null,
}))

vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'ten_1' }),
}))

vi.mock('../../preferences/index.js', () => ({
  resolveForProject: mocks.resolveForProject,
  agentPreferences: async () => ({ data: [], error: null }),
}))

vi.mock('../../docs/docs.policy.js', () => ({
  resolveDocsPolicy: vi.fn(async () => ({ depth: 'basic', gate: 'all' })),
}))

vi.mock('../../guidance/guidance.service.js', () => ({
  modelGuidanceEnabled: async () =>
    Boolean((await mocks.getCapabilities())?.modelGuidance),
  modelGuidanceForExecution: mocks.modelGuidanceForExecution,
  resolve: mocks.resolveGuidance,
}))

vi.mock('../delivery.event-write.js', () => ({
  emitDeliveryEvent: vi.fn(),
  resolveEventActor: () => ({}),
}))

vi.mock('../delivery.decision-references.js', () => ({
  syncDecisionMentions: vi.fn(),
  markDecisionDocsStale: vi.fn(),
}))

vi.mock('../delivery.scope-overlap.js', () => ({
  computeOverlapWarnings: vi.fn().mockResolvedValue([]),
}))

vi.mock('../../issues/index.js', () => ({
  retrieve: mocks.issueRetrieve,
}))

vi.mock('../../comments/index.js', () => ({
  list: mocks.commentsList,
}))

vi.mock('../delivery.report-repository.js', () => ({
  latestFinalReportForBrief: mocks.latestFinalReportForBrief,
}))

vi.mock('../../software/index.js', () => ({
  softwareModuleEnabled: async () => false,
  listRunChanges: async () => [],
}))
vi.mock('../../docs/index.js', () => ({
  briefDocsRequirements: mocks.briefDocsRequirements,
  formatBriefDocs: () => 'DOCS',
  scopeLiteralPrefix: (path: string) => path,
  knownForPaths: async () => ({ entities: [], truncated: false }),
  formatKnown: () => 'KNOWN',
}))
vi.mock('../../releases/release-intelligence.repository.js', () => ({
  findAdoptionUpgradeNotes: async () => [],
}))
vi.mock('../delivery.status-cascade.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../delivery.status-cascade.js')>()
  return {
    ...actual,
    findOpenDecisionBlockersForBrief: mocks.findOpenDecisionBlockersForBrief,
    cascadeBriefExecutionBoundSafely: mocks.cascadeBriefExecutionBoundSafely,
  }
})

import {
  takeBriefSnapshot,
  workIntentForBriefKind,
} from '../delivery.brief-snapshot.js'
import { briefKindForRole, roleForBriefKind } from '../brief-attempts.js'
import { createBrief, updateBrief } from '../delivery.plan-service.js'
import { joinBriefAttempt } from '../delivery.execution-service.js'
import { getBriefContext } from '../delivery.context-service.js'
import { setProvidersForTest } from '../../../providers/index.js'

function makeResolvedPref(key: string, value: unknown) {
  return {
    key,
    value,
    source: 'default' as const,
    sourceScopeId: null,
    lockedBy: null,
    revision: null,
    enforced: false,
  }
}

function makeBriefRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    tenantId: 'ten_1',
    runId: 'run_1',
    phaseId: null,
    stepId: null,
    key: id,
    title: `Brief ${id}`,
    kind: 'implementation',
    bodyMarkdown: '# Brief Body',
    objective: null,
    currentRevision: 1,
    issuedAt: null,
    closedAt: null,
    authorExecutionId: null,
    authorUserId: null,
    status: 'draft',
    scopePaths: [] as string[],
    forbiddenPaths: [] as string[],
    recommendedCapability: null,
    position: 0,
    size: null,
    parentBriefId: null,
    parentSections: [] as string[],
    snapshot: null as {
      takenAt: number
      preferences: unknown[]
      decisions: unknown[]
      guidance?: unknown[]
    } | null,
    createdAt: 1000n,
    updatedAt: 1000n,
    _count: { successors: 0, executions: 0 },
    ...overrides,
  }
}

function makeExecutionRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    tenantId: 'ten_1',
    runId: 'run_1',
    assignedIssueId: 'iss_1',
    stepId: null,
    briefId: null,
    parentExecutionId: null,
    delegationDepth: 0,
    sourceRef: null,
    harnessSessionId: null,
    nativeRef: null,
    continuationOfExecutionId: null,
    continuationNote: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
    role: 'implementer',
    harnessKey: 'codex-cli',
    harnessVersion: null,
    routeKey: null,
    modelKey: 'gpt-6-sol',
    rawModelIdentifier: null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    status: 'running',
    startedAt: 1000n,
    finishedAt: null,
    exitCode: null,
    terminationReason: null,
    reportMarkdown: null,
    reportSummary: null,
    reportResult: null,
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

function makeDecisionRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    tenantId: 'ten_1',
    title: `Decision ${id}`,
    number: 1,
    kind: 'decision',
    status: 'accepted',
    bodyMarkdown: 'Decision text\n\nRationale',
    category: null,
    currentRevision: 1,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

describe('Phase 5b: Brief and Execution snapshots', () => {
  let storedBriefs: Map<string, ReturnType<typeof makeBriefRow>>

  beforeEach(() => {
    vi.resetAllMocks()
    storedBriefs = new Map()

    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: 'ten_1' },
      error: null,
    })
    mocks.resolveRun.mockResolvedValue({
      data: {
        id: 'run_1',
        projectId: 'proj_1',
        issueId: 'iss_1',
        title: 'Run',
        number: 1,
        status: 'planning',
        strategy: 'delegated',
        targets: [],
      },
      error: null,
    })
    mocks.retrieveRun.mockResolvedValue({
      id: 'run_1',
      projectId: 'proj_1',
      issueId: 'iss_1',
    })
    mocks.validateExecution.mockResolvedValue(null)
    mocks.requireDeliveryEnabled.mockResolvedValue(null)
    mocks.getCapabilities.mockResolvedValue({ modelGuidance: true })
    setProvidersForTest({
      runtimeFeatures: {
        getCapabilities: mocks.getCapabilities,
      } as never,
    })

    mocks.resolveForProject.mockResolvedValue({
      data: [
        makeResolvedPref('writing.style', 'concise'),
        makeResolvedPref('briefs.detailLevel', 'standard'),
        makeResolvedPref('reports.style', 'bulleted'),
        makeResolvedPref('delegation.briefSizeLimits', { small: 100 }),
      ],
      error: null,
    })

    mocks.listBriefsByRun.mockResolvedValue([])
    mocks.countBriefExecutions.mockResolvedValue(0)
    mocks.listLiveBriefExecutions.mockResolvedValue([])
    mocks.listReferencesToTarget.mockResolvedValue([])
    mocks.listDecisionsByScope.mockResolvedValue([])

    mocks.createBrief.mockImplementation(async (params) => {
      const b = makeBriefRow(params.id, {
        ...params,
        createdAt: 1000n,
        updatedAt: 1000n,
      })
      storedBriefs.set(params.id, b)
      return b
    })

    mocks.updateBrief.mockImplementation(async (id, params) => {
      const existing = storedBriefs.get(id) ?? makeBriefRow(id)
      const updated = { ...existing, ...params }
      storedBriefs.set(id, updated)
      return updated
    })

    mocks.retrieveBrief.mockImplementation(async (tenantId, id) => {
      return storedBriefs.get(id) ?? null
    })

    mocks.commentsList.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.issueRetrieve.mockResolvedValue({
      data: { id: 'iss_1', identifier: 'P-1', title: 'Issue' },
      error: null,
    })
    mocks.briefDocsRequirements.mockResolvedValue({ requirements: [] })
    mocks.latestFinalReportForBrief.mockResolvedValue(null)
    mocks.listStepsByRun.mockResolvedValue([])
    mocks.listDecisionsByRun.mockResolvedValue([])
    mocks.listDependenciesByRun.mockResolvedValue([])
    mocks.listCriteriaByIssue.mockResolvedValue([])
    mocks.listChecksByRun.mockResolvedValue([])
    mocks.listBriefAttemptSummaries.mockResolvedValue([])
    mocks.listBriefExecutions.mockResolvedValue([])
    mocks.findOpenDecisionBlockersForBrief.mockResolvedValue([])
    mocks.cascadeBriefExecutionBoundSafely.mockResolvedValue(null)
  })

  // 1. takeBriefSnapshot lists a referenced Decision and an accepted phase Decision at their revisions,
  // skips a proposed phase Decision, includes the four preference keys, and returns empty arrays on a repository error.
  describe('1. takeBriefSnapshot', () => {
    it('lists referenced Decision and accepted phase Decision at revisions, skips proposed phase Decision, includes 4 preference keys and the policy depth and gate', async () => {
      const refDecision = makeDecisionRow('dec_ref', {
        number: 2,
        currentRevision: 5,
        status: 'draft',
      })
      const acceptedPhaseDec = makeDecisionRow('dec_accepted', {
        number: 1,
        currentRevision: 3,
        status: 'accepted',
      })
      const proposedPhaseDec = makeDecisionRow('dec_proposed', {
        number: 3,
        currentRevision: 1,
        status: 'proposed',
      })

      mocks.listReferencesToTarget.mockResolvedValue([
        { decisionId: 'dec_ref' },
      ])
      mocks.retrieveDecision.mockImplementation(async (tenantId, id) => {
        if (id === 'dec_ref') return refDecision
        return null
      })
      mocks.listDecisionsByScope.mockResolvedValue([
        acceptedPhaseDec,
        proposedPhaseDec,
      ])

      const snapshot = await takeBriefSnapshot(
        'org_1',
        'ten_1',
        { id: 'b_1', phaseId: 'phase_1' },
        'proj_1'
      )

      expect(snapshot).not.toBeNull()
      if (!snapshot) throw new Error('expected snapshot')
      expect(snapshot.takenAt).toBeTypeOf('number')
      // Depth and gate come from the documentation policy (D08), not preferences.
      expect(mocks.resolveForProject).toHaveBeenCalledWith(
        'org_1',
        'proj_1',
        expect.not.arrayContaining(['docs.depth'])
      )
      expect(snapshot).toMatchObject({ docsDepth: 'basic', docsGate: 'all' })
      expect(snapshot.preferences).toHaveLength(4)
      expect(snapshot.preferences.map((p: { key: string }) => p.key)).toEqual([
        'writing.style',
        'briefs.detailLevel',
        'reports.style',
        'delegation.briefSizeLimits',
      ])

      // Decisions sorted by displayId: D01 before D02; dec_proposed is excluded
      expect(snapshot.decisions).toEqual([
        { id: 'dec_accepted', displayId: '#0001', revision: 3 },
        { id: 'dec_ref', displayId: '#0002', revision: 5 },
      ])
      expect(snapshot.guidance).toEqual([])
    })

    it('returns null on repository error so no empty snapshot is stored', async () => {
      mocks.listReferencesToTarget.mockRejectedValue(new Error('db fail'))

      const snapshot = await takeBriefSnapshot(
        'org_1',
        'ten_1',
        { id: 'b_1', phaseId: 'phase_1' },
        'proj_1'
      )

      expect(snapshot).toBeNull()
    })
  })

  // 2. Create stores a snapshot. Update without an Execution re-takes it.
  // Update with an Execution does not, because the immutability rule rejects instruction edits and status changes do not re-snapshot.
  describe('2. Snapshot lifecycle on create and update', () => {
    it('stores a snapshot on createBrief', async () => {
      const result = await createBrief('org_1', 'run_1', {
        key: 'b-new',
        title: 'New Brief',
        bodyMarkdown: '# New Brief Content',
      })

      expect(result.error).toBeNull()
      expect(mocks.updateBrief).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          snapshot: expect.objectContaining({
            takenAt: expect.any(Number),
            preferences: expect.any(Array),
            decisions: expect.any(Array),
          }),
        })
      )
      const stored = storedBriefs.get(result.data!.id)
      expect(stored?.snapshot).toBeDefined()
    })

    it('re-takes snapshot on updateBrief when Brief has no Execution', async () => {
      const initial = makeBriefRow('b_1', {
        snapshot: { takenAt: 500, preferences: [], decisions: [] },
      })
      storedBriefs.set('b_1', initial)
      mocks.countBriefExecutions.mockResolvedValue(0)

      const result = await updateBrief('org_1', 'b_1', {
        title: 'Updated Title',
      })

      expect(result.error).toBeNull()
      const stored = storedBriefs.get('b_1')
      expect(stored?.snapshot?.preferences).toHaveLength(4)
    })

    it('re-takes snapshot for the new revision on content edit even when Brief has an Execution', async () => {
      const initialSnapshot = { takenAt: 500, preferences: [], decisions: [] }
      const initial = makeBriefRow('b_1', {
        snapshot: initialSnapshot,
      })
      storedBriefs.set('b_1', initial)
      mocks.countBriefExecutions.mockResolvedValue(1)

      const result = await updateBrief('org_1', 'b_1', {
        title: 'Updated Title on Executed Brief',
        revisionNote: 'Clarify title after first attempt',
      })

      expect(result.error).toBeNull()
      const stored = storedBriefs.get('b_1')
      expect(stored?.snapshot?.preferences).toHaveLength(4)
      expect(mocks.updateBrief).toHaveBeenCalledWith(
        'b_1',
        expect.objectContaining({
          revision: expect.objectContaining({
            note: 'Clarify title after first attempt',
          }),
        })
      )
    })

    it('does not re-take snapshot on non-content updateBrief when Brief has an Execution', async () => {
      const initialSnapshot = { takenAt: 500, preferences: [], decisions: [] }
      const initial = makeBriefRow('b_1', {
        snapshot: initialSnapshot,
      })
      storedBriefs.set('b_1', initial)
      mocks.countBriefExecutions.mockResolvedValue(1)

      const result = await updateBrief('org_1', 'b_1', {
        status: 'dispatched',
      })

      expect(result.error).toBeNull()
      const stored = storedBriefs.get('b_1')
      expect(stored?.snapshot).toEqual(initialSnapshot)
    })
  })

  // 3. A join that creates an Execution copies the snapshot and fills guidance with the delivered
  // harness and model guidance revisions (an empty list when none apply or the capability is off).
  // A join that reuses an Execution does not touch it.
  describe('3. Snapshot on joinBriefAttempt', () => {
    it('copies snapshot and fills guidance with delivered harness and model guides when creating Execution', async () => {
      const briefSnapshot = {
        takenAt: 1000,
        preferences: [
          {
            key: 'writing.style',
            value: 'concise',
            source: 'project',
            sourceScopeId: 'prj_1',
            lockedBy: null,
            revision: 1,
            enforced: false,
          },
        ],
        decisions: [{ id: 'd1', displayId: 'D01', revision: 1 }],
        guidance: [],
      }
      const brief = makeBriefRow('b_1', {
        status: 'ready',
        snapshot: briefSnapshot,
      })
      storedBriefs.set('b_1', brief)

      mocks.createExecution.mockImplementation(async (params) =>
        makeExecutionRow(params.id, {
          runId: params.runId,
          briefId: params.briefId,
          role: params.role,
          briefSnapshot: params.briefSnapshot,
        })
      )

      mocks.updateExecutionSnapshot.mockImplementation(
        async (tenantId, id, snap) =>
          makeExecutionRow(id, {
            briefId: 'b_1',
            briefSnapshot: snap,
          })
      )

      mocks.retrieveExecution.mockImplementation(async (tenantId, id) =>
        makeExecutionRow(id, {
          briefId: 'b_1',
          harnessKey: 'codex',
          rawModelIdentifier: 'gemini',
        })
      )

      mocks.modelGuidanceForExecution.mockResolvedValue({
        model: 'gemini',
        guidance: [
          {
            slug: 'models/gemini',
            revisionId: 'rev_m1',
            kind: 'model-guide',
          },
        ],
      })

      mocks.resolveGuidance.mockResolvedValue({
        required: [
          {
            slug: 'harness/codex',
            revisionId: 'rev_h1',
            kind: 'harness-guide',
          },
        ],
        recommended: [],
        optional: [],
      })

      const joinResult = await joinBriefAttempt('org_1', 'b_1', {})

      expect(joinResult.error).toBeNull()
      expect(joinResult.data?.created).toBe(true)

      expect(mocks.updateExecutionSnapshot).toHaveBeenCalledWith(
        'ten_1',
        expect.any(String),
        expect.objectContaining({
          takenAt: 1000,
          guidance: [
            {
              slug: 'harness/codex',
              revisionId: 'rev_h1',
              kind: 'harness-guide',
            },
            {
              slug: 'models/gemini',
              revisionId: 'rev_m1',
              kind: 'model-guide',
            },
          ],
        })
      )
    })

    it('sets empty guidance list on Execution snapshot when model guidance capability is off', async () => {
      mocks.getCapabilities.mockResolvedValue({ modelGuidance: false })
      const briefSnapshot = {
        takenAt: 1000,
        preferences: [],
        decisions: [],
        guidance: [],
      }
      const brief = makeBriefRow('b_1', {
        status: 'ready',
        snapshot: briefSnapshot,
      })
      storedBriefs.set('b_1', brief)

      mocks.createExecution.mockImplementation(async (params) =>
        makeExecutionRow(params.id, {
          runId: params.runId,
          briefId: params.briefId,
          role: params.role,
          briefSnapshot: params.briefSnapshot,
        })
      )

      mocks.updateExecutionSnapshot.mockImplementation(
        async (tenantId, id, snap) =>
          makeExecutionRow(id, {
            briefId: 'b_1',
            briefSnapshot: snap,
          })
      )

      mocks.retrieveExecution.mockImplementation(async (tenantId, id) =>
        makeExecutionRow(id, {
          briefId: 'b_1',
        })
      )

      const joinResult = await joinBriefAttempt('org_1', 'b_1', {})

      expect(joinResult.error).toBeNull()
      expect(joinResult.data?.created).toBe(true)

      expect(mocks.updateExecutionSnapshot).toHaveBeenCalledWith(
        'ten_1',
        expect.any(String),
        expect.objectContaining({
          guidance: [],
        })
      )
    })

    it('copies a valid Brief snapshot to the new Execution and passes it to createExecution', async () => {
      const briefSnapshot = {
        takenAt: 1000,
        preferences: [],
        decisions: [{ id: 'd1', displayId: 'D01', revision: 1 }],
        guidance: [],
      }
      storedBriefs.set(
        'b_1',
        makeBriefRow('b_1', { status: 'ready', snapshot: briefSnapshot })
      )
      mocks.createExecution.mockImplementation(async (params) =>
        makeExecutionRow(params.id, { briefId: params.briefId })
      )
      mocks.updateExecutionSnapshot.mockImplementation(async (_t, id) =>
        makeExecutionRow(id, { briefId: 'b_1' })
      )
      await joinBriefAttempt('org_1', 'b_1', {})
      expect(mocks.createExecution).toHaveBeenCalledWith(
        expect.objectContaining({ briefSnapshot })
      )
    })

    it('preserves Brief-time rule guidance pins when joining an Execution', async () => {
      const briefSnapshot = {
        takenAt: 1000,
        preferences: [],
        decisions: [],
        guidance: [
          {
            slug: 'rules/typescript',
            revisionId: 'rev_pinned_1',
            kind: 'rule',
          },
        ],
      }
      storedBriefs.set(
        'b_1',
        makeBriefRow('b_1', { status: 'ready', snapshot: briefSnapshot })
      )
      mocks.createExecution.mockImplementation(async (params) =>
        makeExecutionRow(params.id, { briefId: params.briefId })
      )
      mocks.updateExecutionSnapshot.mockImplementation(
        async (_tenantId, id, snap) =>
          makeExecutionRow(id, { briefId: 'b_1', briefSnapshot: snap })
      )

      const joinResult = await joinBriefAttempt('org_1', 'b_1', {})
      expect(joinResult.error).toBeNull()
      expect(mocks.updateExecutionSnapshot).toHaveBeenCalledWith(
        'ten_1',
        expect.any(String),
        expect.objectContaining({
          guidance: expect.arrayContaining([
            expect.objectContaining({
              slug: 'rules/typescript',
              revisionId: 'rev_pinned_1',
              kind: 'rule',
            }),
          ]),
        })
      )
    })

    it('records delivered guidance on an Execution of a Brief without a snapshot', async () => {
      storedBriefs.set(
        'b_1',
        makeBriefRow('b_1', { status: 'ready', snapshot: null })
      )
      mocks.createExecution.mockImplementation(async (params) =>
        makeExecutionRow(params.id, { briefId: params.briefId })
      )
      mocks.updateExecutionSnapshot.mockImplementation(async (_t, id) =>
        makeExecutionRow(id, { briefId: 'b_1' })
      )
      const result = await joinBriefAttempt('org_1', 'b_1', {})
      expect(result.error).toBeNull()
      expect(mocks.createExecution).toHaveBeenCalledWith(
        expect.objectContaining({ briefSnapshot: null })
      )
      expect(mocks.updateExecutionSnapshot).toHaveBeenCalledWith(
        'ten_1',
        expect.any(String),
        expect.objectContaining({
          preferences: [],
          decisions: [],
          guidance: [],
        })
      )
    })

    it('keeps the new Execution when recording guidance fails', async () => {
      storedBriefs.set(
        'b_1',
        makeBriefRow('b_1', { status: 'ready', snapshot: null })
      )
      mocks.createExecution.mockImplementation(async (params) =>
        makeExecutionRow(params.id, { briefId: params.briefId })
      )
      mocks.updateExecutionSnapshot.mockRejectedValue(new Error('db down'))
      const result = await joinBriefAttempt('org_1', 'b_1', {})
      expect(result.error).toBeNull()
      expect(result.data?.created).toBe(true)
    })

    it.each([
      { identity: { sessionId: 'exe_caller' }, briefId: 'b_1' },
      { identity: { nativeRef: 'codex:worker' }, briefId: null },
    ])(
      'refuses to resume an Execution in another Run using $identity',
      async ({ identity, briefId }) => {
        const brief = makeBriefRow('b_1', {
          status: 'ready',
          runId: 'run_brief',
          phaseId: 'phase_1',
        })
        storedBriefs.set('b_1', brief)
        const caller = makeExecutionRow('exe_caller', {
          briefId,
          runId: 'run_other',
        })
        mocks.retrieveExecution.mockResolvedValue(caller)
        mocks.findOpenExecutionByNativeRef.mockResolvedValue(caller)

        const result = await joinBriefAttempt('org_1', 'b_1', {
          ...identity,
          requireBriefRun: true,
        })

        expect(result.data).toBeNull()
        expect(result.error?.code).toBe('projects/brief-attempt-run-conflict')
        expect(result.error?.message).toContain('Start a separate worker')
        expect(mocks.createExecution).not.toHaveBeenCalled()
      }
    )

    it('starts a fresh native worker in the Brief’s Run with its step and phase', async () => {
      storedBriefs.set(
        'b_1',
        makeBriefRow('b_1', {
          status: 'ready',
          phaseId: 'phase_1',
          stepId: 'step_1',
        })
      )
      mocks.findOpenExecutionByNativeRef.mockResolvedValue(null)
      const workerRow = (id: string) =>
        makeExecutionRow(id, { briefId: 'b_1', stepId: 'step_1' })
      mocks.createExecution.mockImplementation(async (params) =>
        workerRow(params.id)
      )
      mocks.updateExecutionSnapshot.mockImplementation(async (_tenantId, id) =>
        workerRow(id)
      )

      const result = await joinBriefAttempt('org_1', 'b_1', {
        nativeRef: 'codex:fresh',
        requireBriefRun: true,
      })

      expect(result.error).toBeNull()
      expect(result.data?.brief.phaseId).toBe('phase_1')
      expect(result.data?.execution).toMatchObject({
        runId: 'run_1',
        briefId: 'b_1',
        stepId: 'step_1',
      })
      expect(mocks.createExecution).toHaveBeenCalledWith(
        expect.objectContaining({
          runId: 'run_1',
          briefId: 'b_1',
          stepId: 'step_1',
          nativeRef: 'codex:fresh',
          placeBrief: expect.objectContaining({ requireBriefRun: true }),
        })
      )
    })

    it('reuses the winner of a race after the initial native-ref lookup missed it', async () => {
      storedBriefs.set('b_1', makeBriefRow('b_1', { status: 'ready' }))
      mocks.findOpenExecutionByNativeRef.mockResolvedValue(null)
      const winner = makeExecutionRow('exec_winner', {
        briefId: 'b_1', nativeRef: 'opencode:worker',
      })
      mocks.createExecution.mockResolvedValue(winner)
      mocks.listBriefExecutions.mockResolvedValue([winner])
      const result = await joinBriefAttempt('org_1', 'b_1', { nativeRef: 'opencode:worker' })
      expect(result.data).toMatchObject({ execution: { id: 'exec_winner' }, attempt: 1, created: false })
      expect(mocks.createExecution).toHaveBeenCalledWith(expect.objectContaining({
        reuseNativeBriefAttempt: true, nativeRef: 'opencode:worker',
      }))
      expect(mocks.updateExecutionSnapshot).not.toHaveBeenCalled()
    })

    it('does not touch snapshot when joinBriefAttempt reuses an Execution', async () => {
      const existingExecution = makeExecutionRow('exe_caller', {
        briefId: 'b_1',
      })
      const brief = makeBriefRow('b_1', {
        status: 'ready',
        snapshot: { takenAt: 1000, preferences: [], decisions: [] },
      })
      storedBriefs.set('b_1', brief)

      mocks.retrieveExecution.mockResolvedValue(existingExecution)
      mocks.listBriefExecutions.mockResolvedValue([existingExecution])

      const joinResult = await joinBriefAttempt('org_1', 'b_1', {
        sessionId: 'exe_caller',
        requireBriefRun: true,
      })

      expect(joinResult.error).toBeNull()
      expect(joinResult.data?.created).toBe(false)
      expect(mocks.createExecution).not.toHaveBeenCalled()
      expect(mocks.updateExecutionSnapshot).not.toHaveBeenCalled()
    })
  })

  // 4. Brief context returns the snapshot.
  describe('4. Brief context returns the snapshot', () => {
    it('returns parsed snapshot in context payload when brief has snapshot', async () => {
      const snapshot = {
        takenAt: 12345,
        preferences: [makeResolvedPref('writing.style', 'concise')],
        decisions: [{ id: 'd1', displayId: 'D01', revision: 2 }],
        guidance: [],
      }
      const brief = makeBriefRow('b_1', { snapshot })
      storedBriefs.set('b_1', brief)

      const result = await getBriefContext('org_1', 'b_1')

      expect(result.error).toBeNull()
      expect(result.data?.snapshot).toEqual(snapshot)
    })

    it('returns null snapshot when brief has no snapshot', async () => {
      const brief = makeBriefRow('b_1', { snapshot: null })
      storedBriefs.set('b_1', brief)

      const result = await getBriefContext('org_1', 'b_1')

      expect(result.error).toBeNull()
      expect(result.data?.snapshot).toBeNull()
    })

    it('maps documentation brief kind and documenter role', () => {
      expect(workIntentForBriefKind('documentation')).toBe('documentation')
      expect(roleForBriefKind('documentation')).toBe('documenter')
      expect(briefKindForRole('documenter')).toBe('documentation')
    })
  })
})
