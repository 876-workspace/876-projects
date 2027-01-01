import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  brief: {
    id: 'brief',
    runId: 'run',
    kind: 'implementation',
    key: 'implement',
    title: 'Implement',
    bodyMarkdown: 'Build from research',
    status: 'draft',
    stepId: null as string | null,
    scopePaths: [] as string[],
    forbiddenPaths: [],
    recommendedCapability: null,
    position: 1,
  },
  predecessor: vi.fn(),
  comments: vi.fn(),
  docs: vi.fn(),
  softwareEnabled: vi.fn(),
  known: vi.fn(),
  attempts: vi.fn(async (): Promise<unknown[]> => []),
  modelGuidance: vi.fn(),
  readModelGuidanceBody: vi.fn(),
  recordBriefGuidanceExposure: vi.fn(),
  retrieveBrief: vi.fn(),
  listBriefsByRun: vi.fn(),
  listDecisionsByRun: vi.fn(),
  listDependenciesByRun: vi.fn(),
  listReferencesToTarget: vi.fn(),
  listDecisionsByScope: vi.fn(),
  listDecisionsByIds: vi.fn(),
  retrieveDecision: vi.fn(),
  listDecisionRevisions: vi.fn().mockResolvedValue([]),
  listExecutionsByRun: vi.fn(),
  listCompletionReportsByRun: vi.fn(),
  getCompletionRequirements: vi.fn(),
  developmentLinksList: vi.fn(),
  prismaDecisionFindMany: vi.fn(),
  prismaDecisionReferenceFindMany: vi.fn(),
  runRow: {
    id: 'run',
    projectId: 'project',
    issueId: 'issue',
    planId: null as string | null,
    title: 'Run',
    number: 1,
    status: 'planning',
    strategy: 'delegated',
    targets: [] as string[],
  },
  agentPreferences: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveTask: vi.fn(),
  listFindingsForCorrection: vi.fn(),
  bindExecutionToCorrectionTask: vi.fn(),
  findAdoptionUpgradeNotes: vi.fn<(...args: unknown[]) => Promise<unknown[]>>(
    async () => []
  ),
  phaseRow: vi.fn<() => Promise<unknown>>(async () => null),
  issueRows: vi.fn<() => Promise<unknown[]>>(async () => []),
  retrieveIssue: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    decision: {
      findMany: (...args: unknown[]) => mocks.prismaDecisionFindMany(...args),
    },
    decisionReference: {
      findMany: (...args: unknown[]) =>
        mocks.prismaDecisionReferenceFindMany(...args),
    },
    planPhase: {
      findFirst: () => mocks.phaseRow(),
    },
    issue: {
      findMany: () => mocks.issueRows(),
    },
    phaseNote: {
      findMany: async () => [],
      findFirst: async () => null,
    },
    execution: {
      findMany: async () => [],
    },
    brief: {
      findMany: async () => [],
    },
  },
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant' }),
}))
vi.mock('../delivery.service.js', () => ({
  requireDeliveryEnabled: async () => null,
  resolveEnabledTenant: async () => ({ data: { id: 'tenant' }, error: null }),
  resolveRun: async () => ({
    data: mocks.runRow,
    error: null,
  }),
}))
vi.mock('../../issues/index.js', () => ({
  retrieve: mocks.retrieveIssue,
}))
vi.mock('../../software/index.js', () => ({
  softwareModuleEnabled: mocks.softwareEnabled,
  listRunChanges: async () => [],
}))
vi.mock('../../docs/index.js', () => ({
  briefDocsRequirements: mocks.docs,
  docsDebtForRun: async () => ({
    blocked: 0,
    oldestBlockedAt: null,
    tier1Unresolved: [],
  }),
  scopeLiteralPrefix: (path: string) => path,
  knownForPaths: mocks.known,
  formatKnown: () => 'KNOWN-SECTION',
  formatBriefDocs: (docs: { requirements: unknown[] }) =>
    docs.requirements.length ? 'DOCS-SECTION' : 'DOCS-NONE',
}))
vi.mock('../../comments/index.js', () => ({ list: mocks.comments }))
vi.mock('../../development-links/index.js', () => ({
  list: (...args: unknown[]) => mocks.developmentLinksList(...args),
}))
vi.mock('../delivery.report-repository.js', () => ({
  latestFinalReportForBrief: mocks.predecessor,
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveBrief: (...args: unknown[]) => mocks.retrieveBrief(...args),
  retrieveExecution: (...args: unknown[]) => mocks.retrieveExecution(...args),
  retrieveRun: async () => ({
    id: 'run',
    projectId: 'project',
    issueId: 'issue',
  }),
  listStepsByRun: async () => [],
  listBriefsByRun: (...args: unknown[]) => mocks.listBriefsByRun(...args),
  listDecisionsByRun: (...args: unknown[]) => mocks.listDecisionsByRun(...args),
  listDependenciesByRun: (...args: unknown[]) =>
    mocks.listDependenciesByRun(...args),
  listCriteriaByIssue: async () => [],
  listChecksByRun: async () => [],
  listExecutionsByRun: (...args: unknown[]) =>
    mocks.listExecutionsByRun(...args),
  listCompletionReportsByRun: (...args: unknown[]) =>
    mocks.listCompletionReportsByRun(...args),
  getCompletionRequirements: (...args: unknown[]) =>
    mocks.getCompletionRequirements(...args),
  listBriefAttemptSummaries: mocks.attempts,
  listBriefRevisions: async () => [],
  retrieveBriefRevision: async () => null,
  listBriefNotes: async () => [],
  listResumeNotes: async () => [],
  listBriefExecutions: async () => [],
  retrieveLatestReport: async () => null,
  listReferencesToTarget: (...args: unknown[]) =>
    mocks.listReferencesToTarget(...args),
  listDecisionsByScope: (...args: unknown[]) =>
    mocks.listDecisionsByScope(...args),
  listDecisionsByIds: (...args: unknown[]) => mocks.listDecisionsByIds(...args),
  retrieveDecision: (...args: unknown[]) => mocks.retrieveDecision(...args),
  listDecisionRevisions: (...args: unknown[]) =>
    mocks.listDecisionRevisions(...args),
}))
vi.mock('../../run-tasks/index.js', () => ({
  retrieveTask: (...args: unknown[]) => mocks.retrieveTask(...args),
}))
vi.mock('../../reviews/reviews.repository.js', () => ({
  listFindingsForCorrection: (...args: unknown[]) =>
    mocks.listFindingsForCorrection(...args),
  bindExecutionToCorrectionTask: (...args: unknown[]) =>
    mocks.bindExecutionToCorrectionTask(...args),
}))
vi.mock('../../preferences/index.js', () => ({
  agentPreferences: (...args: unknown[]) => mocks.agentPreferences(...args),
}))
vi.mock('../delivery.serializers.js', () => ({
  serializeBrief: (row: unknown) => row,
  serializeRun: (row: unknown) => row,
  serializeRunStep: (row: unknown) => row,
  serializeDecision: (row: unknown) => row,
  serializeRunDependency: (row: unknown) => row,
  serializeAcceptanceCriterion: (row: unknown) => row,
  serializeVerification: (row: unknown) => row,
  serializeExecution: (row: unknown) => row,
}))
vi.mock('../../guidance/guidance.service.js', () => ({
  modelGuidanceForExecution: mocks.modelGuidance,
  readModelGuidanceBody: mocks.readModelGuidanceBody,
  recordBriefGuidanceExposure: mocks.recordBriefGuidanceExposure,
}))
vi.mock('../../releases/release-intelligence.repository.js', () => ({
  findAdoptionUpgradeNotes: (...args: unknown[]) =>
    mocks.findAdoptionUpgradeNotes(...args),
}))
const { getBriefContext, getRunContext } =
  await import('../delivery.context-service.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.runRow.planId = null
  mocks.retrieveIssue.mockImplementation(async () => ({
    data: {
      id: 'issue',
      identifier: 'P-1',
      title: 'Issue',
      description: 'Description',
    },
    error: null,
  }))
  mocks.retrieveBrief.mockImplementation(async () => mocks.brief)
  mocks.retrieveExecution.mockImplementation(async () => null)
  mocks.retrieveTask.mockImplementation(async () => ({
    data: null,
    error: null,
  }))
  mocks.listFindingsForCorrection.mockImplementation(async () => [])
  mocks.bindExecutionToCorrectionTask.mockImplementation(
    async (input: { remediations: unknown[] }) => ({
      remediations: input.remediations,
    })
  )
  mocks.listBriefsByRun.mockImplementation(async () => [mocks.brief])
  mocks.listDecisionsByRun.mockImplementation(async () => [])
  mocks.listDependenciesByRun.mockImplementation(async () => [])
  mocks.listReferencesToTarget.mockImplementation(async () => [])
  mocks.listDecisionsByScope.mockImplementation(async () => [])
  mocks.listDecisionsByIds.mockImplementation(async () => [])
  mocks.retrieveDecision.mockImplementation(async () => null)
  mocks.listExecutionsByRun.mockImplementation(async () => [])
  mocks.listCompletionReportsByRun.mockImplementation(async () => [])
  mocks.getCompletionRequirements.mockImplementation(async () => ({
    taskAttempts: [],
    policy: null,
    reconciliation: null,
    touchedEntities: [],
    staleBindings: [],
  }))
  mocks.developmentLinksList.mockImplementation(async () => ({
    data: [],
    error: null,
  }))
  mocks.prismaDecisionFindMany.mockImplementation(async () => [])
  mocks.prismaDecisionReferenceFindMany.mockImplementation(async () => [])
  mocks.agentPreferences.mockImplementation(async () => ({
    data: [],
    error: null,
  }))
  mocks.softwareEnabled.mockResolvedValue(false)
  mocks.known.mockResolvedValue({ entities: [], truncated: false })
  mocks.findAdoptionUpgradeNotes.mockResolvedValue([])
})

describe('delegate pull context', () => {
  beforeEach(() => {
    mocks.docs.mockResolvedValue({ requirements: [], omitted: 0 })
  })
  it('adds predicted docs requirements for the scope paths to text and structure', async () => {
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    const previous = mocks.brief.scopePaths
    mocks.brief.scopePaths = ['sdk/src/resources/**']
    const requirement = {
      tier: 'contract',
      label: 'SDK resource',
      suggestedUnitKey: 'sdk-resource:sdk/docs',
      requires: 'Document it.',
      paths: ['sdk/src/resources'],
    }
    mocks.docs.mockResolvedValue({ requirements: [requirement], omitted: 0 })
    try {
      const result = await getBriefContext('org', 'brief')
      expect(mocks.docs).toHaveBeenCalledWith('tenant', 'project', 'run', [
        'sdk/src/resources/**',
      ])
      expect(result.data?.docs.requirements).toEqual([requirement])
      expect(result.data?.markdown).toContain('DOCS-SECTION')
    } finally {
      mocks.brief.scopePaths = previous
    }
  })
  it('adds the known block before the docs requirements when Documentation is on', async () => {
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    const previous = mocks.brief.scopePaths
    mocks.brief.scopePaths = ['sdk/src/resources/**']
    const known = { entities: [], truncated: false }
    mocks.softwareEnabled.mockResolvedValue(true)
    mocks.known.mockResolvedValue(known)
    try {
      const result = await getBriefContext('org', 'brief')
      expect(mocks.known).toHaveBeenCalledWith('tenant', 'project', [
        'sdk/src/resources/**',
      ])
      expect(result.data?.known).toEqual(known)
      const markdown = result.data?.markdown ?? ''
      expect(markdown.indexOf('KNOWN-SECTION')).toBeGreaterThanOrEqual(0)
      expect(markdown.indexOf('KNOWN-SECTION')).toBeLessThan(
        markdown.indexOf('DOCS-NONE')
      )
    } finally {
      mocks.brief.scopePaths = previous
    }
  })
  it('omits the known block when Documentation is off', async () => {
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    const result = await getBriefContext('org', 'brief')
    expect(mocks.known).not.toHaveBeenCalled()
    expect(result.data).not.toHaveProperty('known')
    expect(result.data?.markdown).not.toContain('KNOWN-SECTION')
  })
  it("names the Issue of the Brief's phase, not the Run's", async () => {
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    const brief = mocks.brief as { phaseId?: string | null }
    brief.phaseId = 'phase_14'
    const phase = {
      id: 'phase_14',
      planId: 'plan_1',
      number: 14,
      title: 'Context',
      objectiveMarkdown: '',
      status: 'active',
      issues: [{ issueId: 'iss_phase' }, { issueId: 'iss_other' }],
    }
    mocks.phaseRow.mockResolvedValue(phase)
    mocks.issueRows.mockResolvedValue([
      { id: 'iss_phase', identifier: 'P-9', title: 'Phase work' },
      { id: 'iss_other', identifier: 'P-10', title: 'Other' },
    ])
    mocks.retrieveIssue.mockImplementation(
      async (_org: string, id: string) => ({
        data: {
          id,
          identifier: id === 'iss_other' ? 'P-10' : 'P-9',
          title: id === 'iss_other' ? 'Other' : 'Phase work',
          description: '',
        },
        error: null,
      })
    )
    try {
      const result = await getBriefContext('org', 'brief')
      expect(result.data?.issue?.id).toBe('iss_phase')
      expect(result.data?.markdown).toContain(
        'Issues: P-9 Phase work (assigned); P-10 Other'
      )
    } finally {
      delete brief.phaseId
      mocks.phaseRow.mockReset()
      mocks.phaseRow.mockImplementation(async () => null)
      mocks.issueRows.mockReset()
      mocks.issueRows.mockImplementation(async () => [])
    }
  })
  it('allows a previously completed brief to be read', async () => {
    const previous = mocks.brief.status
    mocks.brief.status = 'completed'
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    try {
      const result = await getBriefContext('org', 'brief')
      expect(result.error).toBeNull()
      expect(result.data?.brief.status).toBe('completed')
    } finally {
      mocks.brief.status = previous
    }
  })
  it('includes comments, predecessor final summary and expected kind contract', async () => {
    mocks.comments.mockResolvedValue({
      data: { items: [{ id: 'comment', body: 'Use the verified findings.' }] },
      error: null,
    })
    mocks.predecessor.mockResolvedValue({
      id: 'report',
      kind: 'research',
      summary: 'Use the documented pull contract.',
      result: 'completed',
    })
    const result = await getBriefContext('org', 'brief')
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      issue: { id: 'issue' },
      brief: { id: 'brief', kind: 'implementation' },
      comments: [{ id: 'comment' }],
      predecessorReport: {
        id: 'report',
        kind: 'research',
        summary: 'Use the documented pull contract.',
        result: 'completed',
      },
      reportContract: {
        kind: 'implementation',
        template: 'report-implementation',
      },
    })
    expect(result.data?.markdown).toContain('Use the documented pull contract.')
    expect(result.data?.markdown).toContain('Use the verified findings.')
    expect(mocks.predecessor).toHaveBeenCalledWith('tenant', null, 'brief')
  })

  it('includes prior brief attempts in structured context', async () => {
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    mocks.attempts.mockResolvedValueOnce([
      {
        executionId: 'agex_1',
        attempt: 1,
        status: 'failed',
        outcome: 'failed',
        endReason: 'crashed',
        reportResult: 'failed',
        reportSummary: 'OOM during build',
        continuationNote: null,
        startedAt: 100,
        finishedAt: 150,
      },
    ])
    const result = await getBriefContext('org', 'brief')
    expect(result.error).toBeNull()
    expect(result.data?.attempts).toEqual([
      {
        executionId: 'agex_1',
        attempt: 1,
        status: 'failed',
        outcome: 'failed',
        endReason: 'crashed',
        reportResult: 'failed',
        reportSummary: 'OOM during build',
        continuationNote: null,
        startedAt: 100,
        finishedAt: 150,
      },
    ])
  })
})

describe('brief context model guidance', () => {
  const card = (
    slug: string,
    revisionId = `rev_${slug.replace(/\//g, '_')}`,
    revision = 1,
    enforcement: 'mandatory' | 'recommended' | 'optional' = 'recommended'
  ) => ({
    slug,
    revisionId,
    revision,
    guidanceId: `g_${slug.replace(/\//g, '_')}`,
    enforcement,
    card: { summary: `Summary of ${slug}`, rules: ['Rule one', 'Rule two'] },
  })
  beforeEach(() => {
    mocks.docs.mockResolvedValue({ requirements: [], omitted: 0 })
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    mocks.modelGuidance.mockReset()
    mocks.readModelGuidanceBody.mockReset()
    mocks.recordBriefGuidanceExposure.mockReset()
  })
  it('appends the model guidance block when an execution is named and records exposure', async () => {
    mocks.modelGuidance.mockResolvedValue({
      model: 'gemini-3.8-flash-high',
      guidance: [
        card('models/google', 'rev_google', 1),
        card('models/gemini', 'rev_gemini', 2),
      ],
      status: 'delivered',
    })
    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_1',
    })
    expect(mocks.modelGuidance).toHaveBeenCalledWith('org', {
      executionId: 'exe_1',
      projectId: 'project',
      workIntent: 'implementation',
    })
    expect(result.data?.modelGuidance).toHaveLength(2)
    expect(result.data?.markdown).toMatch(
      /\n\n## Guidance for your model \(gemini-3\.8-flash-high\)\n\n- Summary of models\/google\n {2}- Rule one\n {2}- Rule two\n- Summary of models\/gemini\n {2}- Rule one\n {2}- Rule two/
    )
    expect(result.data?.markdown).toContain(
      'projects_read resource guidance {"slug":"models/google","revision":1,"projectId":"project"}'
    )
    expect(result.data?.markdown).toContain(
      'projects_read resource guidance {"slug":"models/gemini","revision":2,"projectId":"project"}'
    )
    expect(mocks.recordBriefGuidanceExposure).toHaveBeenCalledWith(
      'exe_1',
      ['rev_google', 'rev_gemini'],
      undefined
    )
  })
  it('inlines mandatory guide body under ## Required instructions and leaves recommended compact', async () => {
    mocks.readModelGuidanceBody.mockResolvedValue(
      '# Mandatory Gemini Instructions\nFollow strictly.'
    )
    mocks.modelGuidance.mockResolvedValue({
      model: 'gemini-3.8-flash-high',
      guidance: [
        card('models/gemini-required', 'rev_req', 1, 'mandatory'),
        card('models/gemini-tips', 'rev_tips', 2, 'recommended'),
      ],
      status: 'delivered',
    })
    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_1',
    })
    expect(mocks.readModelGuidanceBody).toHaveBeenCalledWith(
      'g_models_gemini-required',
      'rev_req'
    )
    expect(result.data?.markdown).toContain(
      '## Required instructions for your model (gemini-3.8-flash-high)'
    )
    expect(result.data?.markdown).toContain(
      '### models/gemini-required@r1\n\n# Mandatory Gemini Instructions\nFollow strictly.'
    )
    // Mandatory body is inlined; recommended body is not
    expect(result.data?.markdown).toContain(
      '## Guidance for your model (gemini-3.8-flash-high)'
    )
    expect(result.data?.markdown).toContain(
      'Read the full text with projects_read resource guidance {"slug":"models/gemini-tips","revision":2,"projectId":"project"} if you need it.'
    )
    expect(mocks.recordBriefGuidanceExposure).toHaveBeenCalledWith(
      'exe_1',
      ['rev_req', 'rev_tips'],
      undefined
    )
  })
  it('handles overflow: oversized mandatory guide yields retrieval line + MODEL_GUIDANCE_OVERFLOW without truncated body', async () => {
    const hugeBody = '# Critical rules\n' + 'x'.repeat(7000)
    mocks.readModelGuidanceBody.mockResolvedValue(hugeBody)
    mocks.modelGuidance.mockResolvedValue({
      model: 'gemini-3.8-flash-high',
      guidance: [card('models/huge-mandatory', 'rev_huge', 1, 'mandatory')],
      status: 'delivered',
    })
    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_1',
    })
    expect(result.data?.warnings).toEqual(['MODEL_GUIDANCE_OVERFLOW'])
    expect(result.data?.markdown).toContain(
      '### models/huge-mandatory@r1\n\nREQUIRED before starting: call projects_read resource guidance {"slug":"models/huge-mandatory","revision":1,"projectId":"project"}'
    )
    expect(result.data?.markdown).not.toContain('x'.repeat(100))
    // No exposure recorded for guides that overflowed and were not emitted
    expect(mocks.recordBriefGuidanceExposure).not.toHaveBeenCalled()
  })
  it('emits notice on failed status and still succeeds without leaking guides', async () => {
    mocks.modelGuidance.mockResolvedValue({
      model: null,
      guidance: [],
      status: 'failed',
    })
    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_1',
    })
    expect(result.error).toBeNull()
    expect(result.data?.markdown).toContain(
      'Model guidance unavailable (failed); call projects_context with your model if guidance is required.'
    )
    expect(result.data).not.toHaveProperty('modelGuidance')
    expect(mocks.recordBriefGuidanceExposure).not.toHaveBeenCalled()
  })
  it('emits notice on unresolved model without inventing attribution', async () => {
    mocks.modelGuidance.mockResolvedValue({
      model: 'unknown-vendor-model',
      guidance: [],
      status: 'unresolved',
    })
    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_1',
    })
    expect(result.error).toBeNull()
    expect(result.data?.markdown).toContain(
      'Model guidance unavailable (unresolved); call projects_context with your model if guidance is required.'
    )
    expect(result.data).not.toHaveProperty('modelGuidance')
    expect(mocks.recordBriefGuidanceExposure).not.toHaveBeenCalled()
  })
  it('stays silent in Community when modelGuidance=false (status disabled) (#24)', async () => {
    mocks.modelGuidance.mockResolvedValue({
      model: null,
      guidance: [],
      status: 'disabled',
    })
    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_1',
    })
    expect(result.error).toBeNull()
    expect(result.data?.markdown).not.toContain('Model guidance unavailable')
    expect(result.data).not.toHaveProperty('modelGuidance')
    expect(mocks.recordBriefGuidanceExposure).not.toHaveBeenCalled()
  })
  it('changes nothing without an execution or without guides', async () => {
    const plain = await getBriefContext('org', 'brief')
    expect(mocks.modelGuidance).not.toHaveBeenCalled()
    expect(plain.data).not.toHaveProperty('modelGuidance')
    mocks.modelGuidance.mockResolvedValue({
      model: null,
      guidance: [],
      status: 'none',
    })
    const empty = await getBriefContext('org', 'brief', { executionId: 'e' })
    expect(empty.data).not.toHaveProperty('modelGuidance')
    expect(empty.data?.markdown).toBe(plain.data?.markdown)
    expect(empty.data?.markdown).not.toContain('Model guidance unavailable')
  })
  it('still returns the context when model guidance finds nothing', async () => {
    mocks.modelGuidance.mockResolvedValue({
      model: null,
      guidance: [],
      status: 'none',
    })
    const result = await getBriefContext('org', 'brief', { executionId: 'e' })
    expect(result.error).toBeNull()
  })
})

describe('brief context builder (05c)', () => {
  beforeEach(() => {
    mocks.docs.mockResolvedValue({ requirements: [], omitted: 0 })
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockReset()
  })

  it('builds size, parent sections, sharedRules, bindingDecisions, dependencyNotes, settings and exact §12 Markdown blocks', async () => {
    // Brief is pinned at revision 1; the Decision has since moved to revision 2.
    mocks.listDecisionRevisions.mockResolvedValue([
      {
        revision: 2,
        title: 'Renamed later',
        bodyMarkdown: 'Current text after a later edit.',
      },
      {
        revision: 1,
        title: 'Pin Decision revisions on Briefs',
        bodyMarkdown: 'Store pinned revisions in snapshot.',
      },
    ])
    const parentBrief = {
      id: 'brief_05',
      runId: 'run',
      kind: 'implementation',
      key: '05-briefs-and-context',
      title:
        'Brief size, child Briefs, snapshots and the Brief Context Builder',
      bodyMarkdown: [
        '# Phase 5',
        '',
        '## A',
        '',
        'Section A text.',
        '',
        '## B',
        '',
        'Section B intro.',
        '',
        '### B.1',
        '',
        'Nested under B.',
        '',
        '## C',
        '',
        'Section C text.',
      ].join('\n'),
      status: 'running',
      stepId: null,
      scopePaths: [],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 0,
    }
    const sharedRulesBrief = {
      id: 'brief_rules',
      runId: 'run',
      kind: 'implementation',
      key: 'shared-rules',
      title: 'Shared rules',
      bodyMarkdown: 'Use pnpm only. Never run tsc in root.',
      status: 'ready',
      stepId: null,
      scopePaths: [],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 0,
    }
    const depBrief = {
      id: 'brief_05b',
      runId: 'run',
      kind: 'implementation',
      key: '05b-brief-snapshots',
      title: 'Brief snapshots',
      bodyMarkdown: 'Take snapshots',
      status: 'completed',
      stepId: null,
      scopePaths: [],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 1,
    }
    const childBrief = {
      id: 'brief_05c',
      runId: 'run',
      kind: 'implementation',
      key: '05c-brief-context-builder',
      title: 'Brief Context Builder and phase progress',
      bodyMarkdown: 'Implement getBriefContext additions.',
      status: 'ready',
      stepId: null,
      scopePaths: ['apps/api/src/modules/delivery/delivery.context-service.ts'],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 2,
      size: 'small',
      parentBriefId: 'brief_05',
      parentSections: ['B'],
      snapshot: {
        takenAt: 1700000000,
        preferences: [
          {
            key: 'writing.style',
            value: 'concise',
            source: 'project' as const,
            sourceScopeId: 'project',
            lockedBy: null,
            revision: 1,
            enforced: false,
          },
          {
            key: 'briefs.detailLevel',
            value: 'exhaustive',
            source: 'project' as const,
            sourceScopeId: 'project',
            lockedBy: null,
            revision: 1,
            enforced: false,
          },
        ],
        decisions: [{ id: 'dec_2', displayId: 'D02', revision: 1 }],
        guidance: [],
      },
    }

    mocks.retrieveBrief.mockImplementation(
      async (_tenantId: string, id: string) => {
        if (id === 'brief_05c') return childBrief
        if (id === 'brief_05') return parentBrief
        if (id === 'brief_05b') return depBrief
        return null
      }
    )
    mocks.listBriefsByRun.mockResolvedValue([
      sharedRulesBrief,
      parentBrief,
      depBrief,
      childBrief,
    ])
    mocks.listDependenciesByRun.mockResolvedValue([
      {
        id: 'dep_1',
        tenantId: 'tenant',
        runId: 'run',
        fromType: 'brief',
        fromId: 'brief_05c',
        toType: 'brief',
        toId: 'brief_05b',
        createdAt: 1,
      },
    ])
    mocks.retrieveDecision.mockImplementation(
      async (_tenantId: string, id: string) => {
        if (id === 'dec_2') {
          return {
            id: 'dec_2',
            displayId: 'D02',
            title: 'Pin Decision revisions on Briefs',
            bodyMarkdown: 'Current text after a later edit.',
            status: 'superseded',
            supersededById: 'dec_3',
            currentRevision: 2,
          }
        }
        if (id === 'dec_3') {
          return {
            id: 'dec_3',
            displayId: 'D03',
            title: 'Updated Decision revision policy',
            bodyMarkdown: 'Supersedes D02.',
            status: 'accepted',
            supersededById: null,
            currentRevision: 1,
          }
        }
        return null
      }
    )
    mocks.predecessor.mockImplementation(
      async (_tenantId: string, _runId: string, briefId: string) => {
        if (briefId === 'brief_05b') {
          return {
            id: 'rep_05b',
            kind: 'implementation',
            summary: 'Snapshots implemented',
            result: 'completed',
            bodyMarkdown: [
              '# Report 05b',
              '',
              '## Outcome',
              'Complete.',
              '',
              '## Not done',
              'Context builder consumers remain for 05c.',
              '',
              '## Notes for the orchestrator',
              'Use briefSnapshotSchema when reading briefRow.snapshot.',
            ].join('\n'),
          }
        }
        return null
      }
    )

    const result = await getBriefContext('org', 'brief_05c')
    expect(result.error).toBeNull()
    const data = result.data!

    expect(data.size).toBe('small')
    expect(data.parent).toEqual({
      id: 'brief_05',
      key: '05-briefs-and-context',
      title:
        'Brief size, child Briefs, snapshots and the Brief Context Builder',
      sections: [
        {
          heading: 'B',
          text: 'Section B intro.\n\n### B.1\n\nNested under B.',
        },
      ],
    })
    expect(data.sharedRules).toBe('Use pnpm only. Never run tsc in root.')
    expect(data.bindingDecisions).toEqual([
      {
        id: 'dec_2',
        displayId: 'D02',
        title: 'Pin Decision revisions on Briefs',
        revision: 1,
        text: 'Store pinned revisions in snapshot.',
        supersededBy: { id: 'dec_3', displayId: 'D03' },
      },
    ])
    expect(data.dependencyNotes).toEqual([
      {
        briefKey: '05b-brief-snapshots',
        heading: 'Follow-up actions',
        text: 'Context builder consumers remain for 05c.\n\nUse briefSnapshotSchema when reading briefRow.snapshot.',
      },
    ])
    expect(data.settings).toEqual(childBrief.snapshot.preferences)

    const expectedBlocks = [
      '## Size\n\nThis Brief is small. Follow it literally: every step names its file and function; do not make design choices.',
      '## Parent Brief\n\n05-briefs-and-context "Brief size, child Briefs, snapshots and the Brief Context Builder". This Brief implements these sections of it:\n\n### B\n\nSection B intro.\n\n### B.1\n\nNested under B.',
      '## Shared rules\n\nUse pnpm only. Never run tsc in root.',
      '## Binding Decisions\n\n- D02 Pin Decision revisions on Briefs (revision 1): Store pinned revisions in snapshot. Superseded by D03; ask the orchestrator before relying on it.',
      '## From earlier phases\n\n- 05b-brief-snapshots: Follow-up actions: Context builder consumers remain for 05c.\n\nUse briefSnapshotSchema when reading briefRow.snapshot.',
      '## Settings for this Brief\n\nProject settings: writing: concise · briefs: exhaustive',
    ].join('\n\n')

    expect(data.markdown).toContain(expectedBlocks)
    expect(data.markdown.endsWith(expectedBlocks)).toBe(true)
  })

  it('prints the "Section not found" line when a cited parent section is missing', async () => {
    const parentBrief = {
      id: 'brief_05',
      runId: 'run',
      kind: 'implementation',
      key: '05-parent',
      title: 'Parent Brief Title',
      bodyMarkdown: '# Parent\n\n## Existing\n\nSome content.',
      status: 'running',
      stepId: null,
      scopePaths: [],
      forbiddenPaths: [],
      recommendedCapability: null,
      position: 0,
    }
    const childBrief = {
      ...mocks.brief,
      id: 'brief_child',
      parentBriefId: 'brief_05',
      parentSections: ['Missing Section'],
    }
    mocks.retrieveBrief.mockImplementation(
      async (_tenantId: string, id: string) => {
        if (id === 'brief_child') return childBrief
        if (id === 'brief_05') return parentBrief
        return null
      }
    )

    const result = await getBriefContext('org', 'brief_child')
    expect(result.error).toBeNull()
    expect(result.data?.parent).toEqual({
      id: 'brief_05',
      key: '05-parent',
      title: 'Parent Brief Title',
      sections: [{ heading: 'Missing Section', text: null }],
    })
    expect(result.data?.markdown).toContain(
      '## Parent Brief\n\n05-parent "Parent Brief Title". This Brief implements these sections of it:\n\n### Missing Section\n\nSection not found in the parent Brief; ask the orchestrator.'
    )
  })
  it('skips dependency notes that only say none', async () => {
    const depBrief = {
      ...mocks.brief,
      id: 'brief_dep',
      key: 'dep-brief',
      title: 'Dependency',
    }
    const childBrief = { ...mocks.brief, id: 'brief_child' }
    mocks.retrieveBrief.mockImplementation(
      async (_tenantId: string, id: string) =>
        id === 'brief_child' ? childBrief : id === 'brief_dep' ? depBrief : null
    )
    mocks.listBriefsByRun.mockResolvedValue([depBrief, childBrief])
    mocks.listDependenciesByRun.mockResolvedValue([
      {
        id: 'dep_1',
        tenantId: 'tenant',
        runId: 'run',
        fromType: 'brief',
        fromId: 'brief_child',
        toType: 'brief',
        toId: 'brief_dep',
        createdAt: 1,
      },
    ])
    mocks.predecessor.mockResolvedValue({
      id: 'rep_dep',
      kind: 'implementation',
      summary: 's',
      result: 'completed',
      bodyMarkdown:
        '## Not done\n\nnone\n\n## Notes for the orchestrator\n\nKeep the migration order.',
    })
    const result = await getBriefContext('org', 'brief_child')
    expect(result.data?.dependencyNotes).toEqual([
      {
        briefKey: 'dep-brief',
        heading: 'Follow-up actions',
        text: 'Keep the migration order.',
      },
    ])
  })
})

describe('brief context corrections (17d)', () => {
  const correctionTask = {
    id: 'tsk_corr_1',
    issueId: 'issue',
    taskClass: 'correction',
    title: 'Fix missing validation in handler',
    description:
      'Update `src/handler.ts` to validate input and run\n```sh\npnpm test\n```',
  }

  const openFinding = {
    id: 'fnd_1',
    tenantId: 'tenant',
    reviewId: 'rev_1',
    executionId: 'exe_prev',
    briefId: 'brief',
    position: 0,
    title: 'Missing input validation',
    descriptionMarkdown: 'Handler accepts empty payload without checking.',
    category: 'correctness',
    severity: 'major',
    status: 'open',
    cause: 'omission',
    attribution: 'worker',
    evidence: [
      { kind: 'file', path: 'src/handler.ts', startLine: 12, endLine: 18 },
      { kind: 'criterion', text: 'Reject empty payloads.' },
    ],
    remediations: [],
  }

  beforeEach(() => {
    mocks.docs.mockResolvedValue({ requirements: [], omitted: 0 })
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    mocks.modelGuidance.mockResolvedValue({ model: null, guidance: [] })
  })

  it('binds the joined Execution when correction is passed, writes attempted remediations, and renders ## Correction', async () => {
    const executionState: {
      id: string
      runId: string
      briefId: string
      assignedIssueId: string
      taskId: string | null
    } = {
      id: 'exe_join',
      runId: 'run',
      briefId: 'brief',
      assignedIssueId: 'issue',
      taskId: null,
    }
    mocks.retrieveExecution.mockImplementation(async () => executionState)
    mocks.retrieveTask.mockImplementation(
      async (_org: string, taskId: string) =>
        taskId === correctionTask.id
          ? { data: correctionTask, error: null }
          : { data: null, error: { code: 'projects/not-found' } }
    )
    mocks.listFindingsForCorrection.mockResolvedValue([openFinding])
    mocks.bindExecutionToCorrectionTask.mockImplementation(
      async (input: { correctionTaskId: string; remediations: unknown[] }) => {
        executionState.taskId = input.correctionTaskId
        return { remediations: input.remediations }
      }
    )

    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_join',
      correction: 'tsk_corr_1',
    })

    expect(result.error).toBeNull()
    expect(executionState.taskId).toBe('tsk_corr_1')
    expect(mocks.bindExecutionToCorrectionTask).toHaveBeenCalledTimes(1)
    expect(mocks.bindExecutionToCorrectionTask).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant',
        executionId: 'exe_join',
        correctionTaskId: 'tsk_corr_1',
        remediations: [
          expect.objectContaining({
            findingId: 'fnd_1',
            correctionTaskId: 'tsk_corr_1',
            executionId: 'exe_join',
            outcome: 'attempted',
          }),
        ],
      })
    )
    expect(result.data?.correction).toEqual({
      taskId: 'tsk_corr_1',
      description: correctionTask.description,
      findings: [
        {
          id: 'fnd_1',
          label: 'F01',
          severity: 'major',
          category: 'correctness',
          title: 'Missing input validation',
          description: 'Handler accepts empty payload without checking.',
          requirement: 'Reject empty payloads.',
          evidence: openFinding.evidence,
        },
      ],
    })
    expect(result.data?.markdown).toContain('## Correction')
    expect(result.data?.markdown).toContain(
      'F01 (major, correctness): Missing input validation'
    )
    expect(result.data?.markdown).toContain(
      'Handler accepts empty payload without checking.'
    )
    expect(result.data?.markdown).toContain(
      'Requirement: Reject empty payloads.'
    )
    expect(result.data?.markdown).toContain('Evidence: src/handler.ts:12-18')
    expect(result.data?.markdown).toContain(correctionTask.description)
  })

  it('returns the same correction field and ## Correction block when the Execution was already assigned to the Correction at delegation time', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      id: 'exe_delegated',
      runId: 'run',
      briefId: 'brief',
      assignedIssueId: 'issue',
      taskId: 'tsk_corr_1',
    })
    mocks.retrieveTask.mockResolvedValue({
      data: correctionTask,
      error: null,
    })
    mocks.listFindingsForCorrection.mockResolvedValue([openFinding])

    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_delegated',
    })

    expect(result.error).toBeNull()
    expect(mocks.bindExecutionToCorrectionTask).not.toHaveBeenCalled()
    expect(result.data?.correction).toEqual({
      taskId: 'tsk_corr_1',
      description: correctionTask.description,
      findings: [
        {
          id: 'fnd_1',
          label: 'F01',
          severity: 'major',
          category: 'correctness',
          title: 'Missing input validation',
          description: 'Handler accepts empty payload without checking.',
          requirement: 'Reject empty payloads.',
          evidence: openFinding.evidence,
        },
      ],
    })
    expect(result.data?.markdown).toContain('## Correction')
    expect(result.data?.markdown).toContain(
      'F01 (major, correctness): Missing input validation'
    )
  })

  it('rejects correction without an executionId as an input error and binds nothing', async () => {
    const result = await getBriefContext('org', 'brief', {
      correction: 'tsk_corr_1',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.description).toBe(
      'executionId is required with correction.'
    )
    expect(mocks.bindExecutionToCorrectionTask).not.toHaveBeenCalled()
  })

  it('omits correction and ## Correction for an Execution on the same Brief that is not assigned to the Correction', async () => {
    // Even though an open Correction exists on the Brief, an unassigned Execution
    // or one assigned to another task does not receive it.
    mocks.listFindingsForCorrection.mockResolvedValue([openFinding])
    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'exe_plain',
      runId: 'run',
      briefId: 'brief',
      assignedIssueId: 'issue',
      taskId: null,
    })

    const unassigned = await getBriefContext('org', 'brief', {
      executionId: 'exe_plain',
    })
    expect(unassigned.error).toBeNull()
    expect(unassigned.data?.correction).toBeUndefined()
    expect(unassigned.data?.markdown).not.toContain('## Correction')

    mocks.retrieveExecution.mockResolvedValueOnce({
      id: 'exe_other_task',
      runId: 'run',
      briefId: 'brief',
      assignedIssueId: 'issue',
      taskId: 'tsk_impl_1',
    })
    mocks.retrieveTask.mockResolvedValueOnce({
      data: {
        id: 'tsk_impl_1',
        issueId: 'issue',
        taskClass: 'implementation',
        title: 'Normal task',
        description: 'Not a correction',
      },
      error: null,
    })

    const otherTask = await getBriefContext('org', 'brief', {
      executionId: 'exe_other_task',
    })
    expect(otherTask.error).toBeNull()
    expect(otherTask.data?.correction).toBeUndefined()
    expect(otherTask.data?.markdown).not.toContain('## Correction')
  })

  it('rejects a correction that is not a correction task of this Brief Issue with the registry error', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      id: 'exe_join',
      runId: 'run',
      briefId: 'brief',
      assignedIssueId: 'issue',
      taskId: null,
    })
    mocks.retrieveTask.mockResolvedValueOnce({
      data: {
        ...correctionTask,
        id: 'tsk_other_issue',
        issueId: 'other_issue',
      },
      error: null,
    })

    const wrongIssue = await getBriefContext('org', 'brief', {
      executionId: 'exe_join',
      correction: 'tsk_other_issue',
    })
    expect(wrongIssue.data).toBeNull()
    expect(wrongIssue.error).toMatchObject({
      code: 'projects/invalid-request',
    })

    mocks.retrieveTask.mockResolvedValueOnce({
      data: {
        ...correctionTask,
        id: 'tsk_not_corr',
        taskClass: 'implementation',
      },
      error: null,
    })

    const wrongClass = await getBriefContext('org', 'brief', {
      executionId: 'exe_join',
      correction: 'tsk_not_corr',
    })
    expect(wrongClass.data).toBeNull()
    expect(wrongClass.error).toMatchObject({
      code: 'projects/invalid-request',
    })
  })

  it('omits correction and ## Correction once all findings of a Correction are verified', async () => {
    mocks.retrieveExecution.mockResolvedValue({
      id: 'exe_delegated',
      runId: 'run',
      briefId: 'brief',
      assignedIssueId: 'issue',
      taskId: 'tsk_corr_1',
    })
    mocks.retrieveTask.mockResolvedValue({
      data: correctionTask,
      error: null,
    })
    mocks.listFindingsForCorrection.mockResolvedValue([
      { ...openFinding, status: 'verified' },
    ])

    const result = await getBriefContext('org', 'brief', {
      executionId: 'exe_delegated',
    })
    expect(result.error).toBeNull()
    expect(result.data?.correction).toBeUndefined()
    expect(result.data?.markdown).not.toContain('## Correction')
  })

  it('includes bounded producer upgrade notes for adoption Issues in projects_context', async () => {
    mocks.findAdoptionUpgradeNotes.mockResolvedValue([
      {
        releaseId: 'rel_prod_2',
        unit: 'sdk',
        version: '0.3.0',
        upgradeMarkdown: 'Migrate client calls to v2 helper.',
        breakingEntries: [
          { summary: 'Renamed createClient', migration: 'Use makeClient()' },
        ],
      },
    ])

    const result = await getBriefContext('org', 'brief')
    expect(result.error).toBeNull()
    expect(result.data?.upgradeNotes).toHaveLength(1)
    expect(result.data?.markdown).toContain('## Producer upgrade notes')
    expect(result.data?.markdown).toContain('### sdk 0.3.0')
    expect(result.data?.markdown).toContain(
      'Migrate client calls to v2 helper.'
    )
    expect(result.data?.markdown).toContain('Renamed createClient')
  })

  it('reports open Decision blockers with the recorded default, loads referenced ids in one query with real enum targetTypes, and clears once accepted', async () => {
    const prevPhaseId = (mocks.brief as { phaseId?: string | null }).phaseId
    const prevStepId = mocks.brief.stepId
    const prevSnapshot = (mocks.brief as { snapshot?: unknown }).snapshot
    ;(mocks.brief as { phaseId?: string | null }).phaseId = 'pphase_1'
    mocks.brief.stepId = 'impstp_1'
    ;(mocks.brief as { snapshot?: unknown }).snapshot = {
      takenAt: 1700000000,
      preferences: [],
      decisions: [],
      guidance: [],
    }
    try {
      mocks.listReferencesToTarget.mockImplementation(
        async (_tenantId: string, targetType: string, targetId: string) => {
          if (targetType === 'brief' && targetId === 'brief') {
            return [{ decisionId: 'dec_open_1' }]
          }
          if (targetType === 'phase' && targetId === 'pphase_1') {
            return [{ decisionId: 'dec_open_2' }]
          }
          return []
        }
      )
      mocks.listDecisionsByIds.mockResolvedValue([
        {
          id: 'dec_open_1',
          number: 2,
          title: 'OPEN: Retention period',
          kind: 'open-question',
          status: 'proposed',
          bodyMarkdown: 'OPEN: Keep audit logs for 30 days by default.',
        },
        {
          id: 'dec_open_2',
          number: 3,
          title: 'OPEN: Region pinning',
          kind: 'open-question',
          status: 'proposed',
          bodyMarkdown: 'Default: us-east-1.',
        },
      ])

      const blocked = await getBriefContext('org', 'brief')
      expect(blocked.error).toBeNull()
      // Only real decisionTargetTypeSchema enum values ('brief', 'phase') are queried.
      expect(mocks.listReferencesToTarget).toHaveBeenCalledWith(
        'tenant',
        'brief',
        'brief'
      )
      expect(mocks.listReferencesToTarget).toHaveBeenCalledWith(
        'tenant',
        'phase',
        'pphase_1'
      )
      const queriedTargetTypes = mocks.listReferencesToTarget.mock.calls.map(
        (call) => call[1]
      )
      expect(queriedTargetTypes).not.toContain('plan-phase')
      expect(queriedTargetTypes).not.toContain('run-step')
      expect(queriedTargetTypes).not.toContain('step')

      // All referenced Decisions are loaded in ONE repository batch call, never via a per-reference retrieveDecision loop or direct prisma query.
      expect(mocks.listDecisionsByIds).toHaveBeenCalledTimes(1)
      expect(mocks.listDecisionsByIds).toHaveBeenCalledWith('tenant', [
        'dec_open_1',
        'dec_open_2',
      ])
      expect(mocks.retrieveDecision).not.toHaveBeenCalled()
      expect(mocks.prismaDecisionFindMany).not.toHaveBeenCalled()

      expect(blocked.data?.decisionBlockers).toEqual([
        {
          decisionId: 'dec_open_1',
          displayId: '#0002',
          title: 'OPEN: Retention period',
          defaultChoice: 'Keep audit logs for 30 days by default.',
          reason: 'reference',
        },
        {
          decisionId: 'dec_open_2',
          displayId: '#0003',
          title: 'OPEN: Region pinning',
          defaultChoice: 'Default: us-east-1.',
          reason: 'phase',
        },
      ])
      expect(blocked.data?.warnings).toContainEqual(
        expect.stringContaining('#0002')
      )
      expect(blocked.data?.markdown).toContain('## Blocked by open Decisions')
      expect(blocked.data?.markdown).toContain(
        'waiting on the following open Decision'
      )
      expect(blocked.data?.markdown).toContain(
        'Keep audit logs for 30 days by default.'
      )

      // Once accepted, the blocker clears from both structured output and markdown.
      mocks.listDecisionsByIds.mockResolvedValue([
        {
          id: 'dec_open_1',
          number: 2,
          title: 'OPEN: Retention period',
          kind: 'open-question',
          status: 'accepted',
          bodyMarkdown: 'OPEN: Keep audit logs for 30 days by default.',
        },
        {
          id: 'dec_open_2',
          number: 3,
          title: 'OPEN: Region pinning',
          kind: 'open-question',
          status: 'accepted',
          bodyMarkdown: 'Default: us-east-1.',
        },
      ])

      const unblocked = await getBriefContext('org', 'brief')
      expect(unblocked.error).toBeNull()
      expect(unblocked.data?.decisionBlockers).toBeUndefined()
      expect(unblocked.data?.markdown).not.toContain(
        '## Blocked by open Decisions'
      )
    } finally {
      ;(mocks.brief as { phaseId?: string | null }).phaseId = prevPhaseId
      mocks.brief.stepId = prevStepId
      ;(mocks.brief as { snapshot?: unknown }).snapshot = prevSnapshot
    }
  })

  it('lists plan-wide and run-wide open Decisions with their defaults in Run context (projects_context run section)', async () => {
    mocks.runRow.planId = 'wpg_1'
    mocks.listDecisionsByRun.mockResolvedValue([
      {
        id: 'dec_run_wide',
        runId: 'run',
        planId: null,
        phaseId: null,
        stepId: null,
        number: 5,
        title: 'OPEN: Deployment freeze exception',
        kind: 'open-question',
        status: 'proposed',
        bodyMarkdown: 'OPEN: Default to staging only until Monday.',
      },
      {
        id: 'dec_step_scoped',
        runId: 'run',
        planId: null,
        phaseId: null,
        stepId: 'impstp_1',
        number: 6,
        title: 'OPEN: Step-specific choice',
        kind: 'open-question',
        status: 'proposed',
        bodyMarkdown: 'Default: step choice.',
      },
    ])
    mocks.listDecisionsByScope.mockResolvedValue([
      {
        id: 'dec_plan_wide',
        runId: null,
        planId: 'wpg_1',
        phaseId: null,
        stepId: null,
        number: 4,
        title: 'OPEN: Metrics backend',
        kind: 'open-question',
        status: 'proposed',
        bodyMarkdown: 'Default: Prometheus.',
      },
      {
        id: 'dec_brief_ref',
        runId: null,
        planId: 'wpg_1',
        phaseId: null,
        stepId: null,
        number: 7,
        title: 'OPEN: Brief-specific choice',
        kind: 'open-question',
        status: 'proposed',
        bodyMarkdown: 'Default: brief choice.',
      },
      {
        id: 'dec_accepted_wide',
        runId: null,
        planId: 'wpg_1',
        phaseId: null,
        stepId: null,
        number: 1,
        title: 'Accepted wide decision',
        kind: 'open-question',
        status: 'accepted',
        bodyMarkdown: 'Already decided.',
      },
    ])
    mocks.prismaDecisionReferenceFindMany.mockResolvedValue([
      { decisionId: 'dec_brief_ref', targetType: 'brief' },
    ])

    const res = await getRunContext('org', 'run')
    expect(res.error).toBeNull()
    expect(res.data?.openDecisions).toEqual([
      {
        decisionId: 'dec_plan_wide',
        displayId: '#0004',
        title: 'OPEN: Metrics backend',
        defaultChoice: 'Default: Prometheus.',
        scope: 'plan',
      },
      {
        decisionId: 'dec_run_wide',
        displayId: '#0005',
        title: 'OPEN: Deployment freeze exception',
        defaultChoice: 'Default to staging only until Monday.',
        scope: 'run',
      },
    ])
    expect(res.data?.markdown).toContain('## Open Decisions')
    expect(res.data?.markdown).toContain('#0004 (dec_plan_wide)')
    expect(res.data?.markdown).toContain('Default: Prometheus.')
    expect(res.data?.markdown).toContain('#0005 (dec_run_wide)')
    expect(res.data?.markdown).toContain(
      'Default to staging only until Monday.'
    )
    expect(res.data?.markdown).not.toContain('dec_step_scoped')
    expect(res.data?.markdown).not.toContain('dec_brief_ref')
    expect(res.data?.markdown).not.toContain('dec_accepted_wide')
  })
})
