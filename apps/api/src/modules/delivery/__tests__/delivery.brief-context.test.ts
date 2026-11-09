import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  brief: {
    id: 'brief',
    runId: 'run',
    kind: 'implementation',
    predecessorBriefId: 'research',
    key: 'implement',
    title: 'Implement',
    bodyMarkdown: 'Build from research',
    status: 'draft',
    stepId: null,
    scopePaths: [] as string[],
    forbiddenPaths: [],
    recommendedCapability: null,
    position: 1,
  },
  predecessor: vi.fn(),
  comments: vi.fn(),
  docs: vi.fn(),
  attempts: vi.fn(async () => []),
  modelGuidance: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 'tenant' }),
}))
vi.mock('../delivery.service.js', () => ({
  requireDeliveryEnabled: async () => null,
  resolveRun: async () => ({
    data: {
      id: 'run',
      projectId: 'project',
      issueId: 'issue',
      title: 'Run',
      number: 1,
      status: 'planning',
      strategy: 'delegated',
      targets: [],
    },
    error: null,
  }),
}))
vi.mock('../../issues/index.js', () => ({
  retrieve: async () => ({
    data: {
      id: 'issue',
      identifier: 'P-1',
      title: 'Issue',
      description: 'Description',
    },
    error: null,
  }),
}))
vi.mock('../../docs/index.js', () => ({
  briefDocsRequirements: mocks.docs,
  formatBriefDocs: (docs: { requirements: unknown[] }) =>
    docs.requirements.length ? 'DOCS-SECTION' : 'DOCS-NONE',
}))
vi.mock('../../comments/index.js', () => ({ list: mocks.comments }))
vi.mock('../delivery.report-repository.js', () => ({
  latestFinalReportForBrief: mocks.predecessor,
}))
vi.mock('../delivery.repository.js', () => ({
  retrieveBrief: async () => mocks.brief,
  listStepsByRun: async () => [],
  listBriefsByRun: async () => [mocks.brief],
  listDecisionsByRun: async () => [],
  listDependenciesByRun: async () => [],
  listCriteriaByIssue: async () => [],
  listChecksByRun: async () => [],
  listBriefAttemptSummaries: mocks.attempts,
}))
vi.mock('../delivery.serializers.js', () => ({
  serializeBrief: (row: unknown) => row,
  serializeRun: (row: unknown) => row,
  serializeRunStep: (row: unknown) => row,
  serializeDecision: (row: unknown) => row,
  serializeRunDependency: (row: unknown) => row,
  serializeAcceptanceCriterion: (row: unknown) => row,
  serializeVerification: (row: unknown) => row,
}))
vi.mock('../../guidance/guidance.service.js', () => ({
  modelGuidanceForExecution: mocks.modelGuidance,
}))
const { getBriefContext } = await import('../delivery.context-service.js')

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
    expect(mocks.predecessor).toHaveBeenCalledWith('tenant', 'run', 'research')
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
  const card = (slug: string) => ({
    slug,
    card: { summary: `Summary of ${slug}`, rules: ['Rule one', 'Rule two'] },
  })
  beforeEach(() => {
    mocks.docs.mockResolvedValue({ requirements: [], omitted: 0 })
    mocks.comments.mockResolvedValue({ data: { items: [] }, error: null })
    mocks.predecessor.mockResolvedValue(null)
    mocks.modelGuidance.mockReset()
  })
  it('appends the model guidance block when an execution is named', async () => {
    mocks.modelGuidance.mockResolvedValue({
      model: 'gemini-3.8-flash-high',
      guidance: [card('models/google'), card('models/gemini')],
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
      /\n\n## Guidance for your model \(gemini-3\.8-flash-high\)\n\n- Summary of models\/google\n {2}- Rule one\n {2}- Rule two\n- Summary of models\/gemini\n {2}- Rule one\n {2}- Rule two\n\nRead the full text with guidance_get\("models\/google"\) if you need it\.\nRead the full text with guidance_get\("models\/gemini"\) if you need it\.$/
    )
  })
  it('changes nothing without an execution or without guides', async () => {
    const plain = await getBriefContext('org', 'brief')
    expect(mocks.modelGuidance).not.toHaveBeenCalled()
    expect(plain.data).not.toHaveProperty('modelGuidance')
    mocks.modelGuidance.mockResolvedValue({ model: null, guidance: [] })
    const empty = await getBriefContext('org', 'brief', { executionId: 'e' })
    expect(empty.data).not.toHaveProperty('modelGuidance')
    expect(empty.data?.markdown).toBe(plain.data?.markdown)
  })
  it('still returns the context when model guidance finds nothing', async () => {
    mocks.modelGuidance.mockResolvedValue({ model: null, guidance: [] })
    const result = await getBriefContext('org', 'brief', { executionId: 'e' })
    expect(result.error).toBeNull()
  })
})
