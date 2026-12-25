import { executionContextOutputSchema } from './schemas.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllEnvs())

import type {
  AcceptanceCriterion,
  DevelopmentTrackingPolicy,
  Execution,
  ExecutionReport,
  ExecutionReportSummaryList,
  Brief,
  Decision,
  Run,
  RunStep,
  Repository,
  Verification,
} from '@876/projects/contracts'
import { formatBrief } from '@876/projects/delivery-brief'
import {
  briefsCreateSchema,
  briefsUpdateSchema,
  executionCreateSchema,
  runsCompleteSchema,
} from './schemas.js'
import { registerProjectTools } from './tool-definitions.js'
import type { McpServer } from '@modelcontextprotocol/server'

import {
  config,
  createClient,
  mockIssue,
  textOf,
} from './handlers.test-fixtures.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  registerPid,
  readPidEntry,
  processStartTime,
} from '@876/projects/agent-lineage'
import {
  getCurrentSession,
  setCurrentSession,
  setCurrentPidEntry,
} from './agent-session-tools.js'
import {
  handleAcceptanceCriteriaCreate,
  handleAcceptanceCriteriaList,
  handleExecutionContext,
  handleExecutionCreate,
  handleExecutionRecordExternal,
  handleExecutionReport,
  handleExecutionReportGet,
  handleExecutionReportSubmit,
  handleExecutionReportsList,
  handleExecutionUpdate,
  handleAiCatalogDeveloperGet,
  handleAiCatalogDevelopersList,
  handleAiCatalogFamiliesList,
  handleAiCatalogFamilyGet,
  handleAiCatalogHarnessGet,
  handleAiCatalogModelsList,
  handleAiCatalogRuntimeOptionsGet,
  handleAiCatalogSearch,
  handleBriefContext,
  handleBriefsCreate,
  handleBriefsUpdate,
  handleRunContext,
  handleDecisionsCreate,
  handleDecisionsUpdate,
  handleDevelopmentPolicyGet,
  handleDevelopmentPolicyUpdate,
  handleRunHandoff,
  handleRunsComplete,
  handleRunsCreate,
  handleRunsList,
  handleRunStepsCreate,
  handleRunTasksList,
  handleRepositoriesCreate,
  handleRepositoriesList,
  handleVerificationCreate,
  handleVerificationUpdate,
} from './handlers.js'

/** Isolate HOME, agent env vars, and session/PID globals from host agent state. */
function useIsolatedDeliveryEnv() {
  let isolatedHome: string | undefined

  beforeEach(async () => {
    vi.restoreAllMocks()
    isolatedHome = await mkdtemp(join(tmpdir(), 'mcp-delivery-home-'))
    vi.stubEnv('HOME', isolatedHome)
    for (const key of [
      'PROJECTS_PARENT_SESSION',
      'PROJECTS_EXECUTION_ID',
      'PROJECTS_CALLER_EXECUTION_ID',
      'PROJECTS_BRIEF_ID',
    ]) {
      vi.stubEnv(key, undefined)
    }
    setCurrentSession(undefined)
    setCurrentPidEntry(null, isolatedHome)
  })

  afterEach(async () => {
    setCurrentSession(undefined)
    vi.unstubAllEnvs()
    setCurrentPidEntry(null)
    if (isolatedHome) {
      await rm(isolatedHome, { recursive: true, force: true })
      isolatedHome = undefined
    }
  })
}

describe('delivery handlers', () => {
  it('accepts exact model variants and separate raw reasoning attribution', () => {
    expect(
      executionCreateSchema.parse({
        run: 'imprun_1',
        role: 'implementer',
        modelKey: 'gpt-6-luna',
        rawModelIdentifier: 'GPT-6.1 Luna',
        reasoningEffort: 'medium',
        rawReasoningEffort: 'low',
      })
    ).toMatchObject({
      modelKey: 'gpt-6-luna',
      rawModelIdentifier: 'GPT-6.1 Luna',
      reasoningEffort: 'medium',
      rawReasoningEffort: 'low',
    })
  })
  const { client } = createClient()
  useIsolatedDeliveryEnv()

  const mockRun: Run = {
    object: 'projects.run',
    id: 'imprun_1',
    tenantId: 'tnt_123',
    issueId: 'iss_123',
    projectId: 'prj_console',
    number: 1,
    title: 'First run',
    status: 'implementing',
    strategy: 'delegated',
    baseBranch: 'main',
    workingBranch: 'feature/delivery',
    targets: ['src/server'],
    startedAt: null,
    completedAt: null,
    createdByUserId: null,
    sourceRef: null,
    planId: null,
    docsStatus: null,
    planRevisionId: null,
    harnessSessionId: null,
    executionPattern: null,
    baseRevision: null,
    result: null,
    completionSummary: null,
    trackingPolicySnapshot: null,
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }

  const mockStep: RunStep = {
    object: 'projects.run-step',
    id: 'impstp_1',
    tenantId: 'tnt_123',
    runId: 'imprun_1',
    key: 'schema',
    title: 'Schema',
    descriptionMarkdown: 'Model the domain.',
    status: 'planned',
    kind: null,
    objectiveMarkdown: null,
    completionCriteria: null,
    sourceRef: null,
    position: 0,
    startedAt: null,
    finishedAt: null,
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }

  const mockBrief: Brief = {
    kind: 'implementation',
    object: 'projects.brief',
    id: 'impbrf_1',
    tenantId: 'tnt_123',
    runId: 'imprun_1',
    stepId: 'impstp_1',
    key: 'schema-brief',
    title: 'Schema brief',
    bodyMarkdown: 'Write the Prisma schema.',
    objective: null,
    status: 'dispatched',
    scopePaths: ['src/server/prisma'],
    forbiddenPaths: ['apps/console'],
    recommendedCapability: null,
    position: 0,
    size: null,
    dataLevel: null,
    parentBriefId: null,
    parentSections: [],
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }

  const mockDecision: Decision = {
    object: 'projects.decision',
    id: 'impdec_1',
    tenantId: 'tnt_123',
    runId: 'imprun_1',
    stepId: null,
    title: 'Use BigInt timestamps',
    kind: 'decision',
    createdByUserId: null,
    createdByExecutionId: null,
    bodyMarkdown: 'Unix seconds as BigInt.',
    status: 'accepted',
    supersededById: null,
    projectId: 'prj_1',
    number: 1,
    displayId: 'D01',
    planKey: null,
    category: null,
    alternatives: [],
    consequencesMarkdown: '',
    decidedAt: null,
    decidedByUserId: null,
    decidedByExecutionId: null,
    provenance: 'native',
    sourceRef: null,
    currentRevision: 1,
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }

  const mockExecution: Execution = {
    object: 'projects.execution',
    id: 'agex_1',
    tenantId: 'tnt_123',
    runId: 'imprun_1',
    stepId: null,
    briefId: 'impbrf_1',
    parentExecutionId: null,
    delegationDepth: 0,
    harnessSessionId: null,
    sourceRef: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
    role: 'implementer',
    harnessKey: 'codex-cli',
    harnessVersion: null,
    routeKey: 'openrouter',
    modelKey: 'gpt-6-sol',
    rawModelIdentifier: null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    modelName: null,
    harnessName: null,
    modelIconKey: null,
    harnessIconKey: null,
    attributionResolution: 'unknown',
    status: 'completed',
    startedAt: 1788400000,
    finishedAt: 1788400100,
    exitCode: 0,
    terminationReason: null,
    reportMarkdown: 'Done.',
    reportSummary: 'Done.',
    reportResult: 'completed',
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: 1788400000,
    updatedAt: 1788400100,
  }

  const mockReport: ExecutionReport = {
    object: 'projects.execution-report',
    id: 'agexrpt_1',
    tenantId: 'tnt_123',
    executionId: 'agex_1',
    sequence: 1,
    kind: 'implementation',
    status: 'final',
    result: 'completed',
    title: 'Variant inventory implementation',
    summary: 'Implemented inventory tracking and tests.',
    bodyMarkdown: '## Completed\n- API contracts',
    sourceRef: null,
    artifactType: null,
    artifactMetadata: null,
    supersedesReportId: null,
    submittedAt: 1788400100,
    finalizedAt: 1788400100,
    createdAt: 1788400100,
    updatedAt: 1788400100,
  }

  const mockReportList: ExecutionReportSummaryList = {
    object: 'list',
    data: [
      {
        ...mockReport,
        modelKey: 'gpt-6-sol',
        rawModelIdentifier: null,
        modelProviderKey: null,
        harnessKey: 'codex-cli',
        routeKey: 'openrouter',
        role: 'implementer',
        issueId: 'iss_123',
        issueIdentifier: 'CONSOLE-12',
        projectId: 'prj_console',
        projectKey: 'CONSOLE',
        runId: 'imprun_1',
        runNumber: 1,
      },
    ],
    has_more: false,
    total_count: null,
    url: '/v1/organizations/org_test_123/delivery/reports',
  }

  const mockCheck: Verification = {
    object: 'projects.verification',
    id: 'verchk_1',
    tenantId: 'tnt_123',
    runId: 'imprun_1',
    subjectType: 'run',
    subjectId: 'imprun_1',
    stepId: null,
    briefId: null,
    executionId: null,
    name: 'typecheck',
    kind: 'typecheck',
    level: 'worker',
    command: 'pnpm typecheck',
    status: 'passed',
    summary: 'Clean.',
    testCount: null,
    failureCount: null,
    durationMs: null,
    externalUrl: null,
    verifiedAt: 1788400100,
    fingerprint: null,
    machineId: null,
    exitCode: null,
    startedAt: null,
    finishedAt: null,
    toolchain: null,
    outputDigest: null,
    createdAt: 1788400000,
    updatedAt: 1788400100,
  }

  const mockCriterion: AcceptanceCriterion = {
    object: 'projects.acceptance-criterion',
    id: 'acccrt_1',
    tenantId: 'tnt_123',
    issueId: 'iss_123',
    description: 'Schema validates',
    position: 0,
    status: 'passed',
    verifiedAt: 1788400100,
    verifiedByUserId: null,
    verifiedByExecutionId: null,
    createdAt: 1788400000,
    updatedAt: 1788400100,
  }

  const mockRepository: Repository = {
    object: 'projects.repository',
    id: 'repo_1',
    tenantId: 'tnt_123',
    name: 'delivery',
    url: 'https://example.test/delivery.git',
    providerKey: 'github',
    defaultBranch: 'main',
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }

  function listEnvelope<T>(items: T[]) {
    return {
      object: 'list' as const,
      data: items,
      has_more: false,
      total_count: items.length,
      url: '/v1/organizations/org_test_123/delivery',
    }
  }

  it('repository.list formats every repository', async () => {
    const listSpy = vi
      .spyOn(client.delivery.repositories, 'list')
      .mockResolvedValueOnce({
        data: listEnvelope([mockRepository]),
        error: null,
      })
    const result = await handleRepositoriesList(client, config, {})
    expect(listSpy).toHaveBeenCalledWith('org_test_123')
    expect(textOf(result)).toContain('delivery')
    expect(result.isError).toBeUndefined()
  })

  it('repositories.create forwards the input', async () => {
    const createSpy = vi
      .spyOn(client.delivery.repositories, 'create')
      .mockResolvedValueOnce({ data: mockRepository, error: null })
    const result = await handleRepositoriesCreate(client, config, {
      name: 'delivery',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', { name: 'delivery' })
    expect(textOf(result)).toContain('delivery')
  })

  it('run.list forwards the filters and writes one line per Run', async () => {
    const day = 86_400
    const row = {
      id: 'imprun_1',
      title: 'First run',
      status: 'implementing' as const,
      issueKey: 'CONSOLE-12',
      issueTitle: 'Customer list filters',
      issueStatus: 'done',
      projectKey: 'CONSOLE',
      planId: null,
      updatedAt: Math.floor(Date.now() / 1000) - 40 * day,
      openSessions: 0,
    }
    const listSpy = vi
      .spyOn(client.delivery.runs, 'listAll')
      .mockResolvedValueOnce({
        data: {
          ...listEnvelope([row]),
          has_more: true,
          total_count: null,
          next_cursor: '100:imprun_1',
        },
        error: null,
      })
    const filters = {
      status: 'open' as const,
      issueStatus: 'completed' as const,
      startingAfter: '200:imprun_0',
    }
    const result = await handleRunsList(client, config, filters)
    expect(listSpy).toHaveBeenCalledWith('org_test_123', filters)
    expect(textOf(result)).toBe(
      'imprun_1 implementing — CONSOLE-12 Customer list filters (done), 40 days old'
    )
    expect(result.structuredContent).toMatchObject({
      hasMore: true,
      nextStartingAfter: '100:imprun_1',
    })
  })

  it('run.create separates the issue ref from the input', async () => {
    const createSpy = vi
      .spyOn(client.delivery.runs, 'create')
      .mockResolvedValueOnce({ data: mockRun, error: null })
    await handleRunsCreate(client, config, {
      ref: 'CONSOLE-12',
      title: 'First run',
      executionPattern: 'direct',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      title: 'First run',
      executionPattern: 'direct',
    })
  })

  it('requires an explicit execution topology for new Runs', async () => {
    const createSpy = vi.spyOn(client.delivery.runs, 'create')
    const result = await handleRunsCreate(client, config, {
      ref: 'CONSOLE-12',
      title: 'Missing topology',
    })
    expect(createSpy).not.toHaveBeenCalled()
    expect(textOf(result)).toContain('executionPattern')
  })

  it('run.complete finishes the run', async () => {
    vi.stubEnv('PROJECTS_CALLER_EXECUTION_ID', 'agex_root')
    vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValueOnce({
      data: mockRun,
      error: null,
    })
    const completeSpy = vi
      .spyOn(client.delivery.runs, 'complete')
      .mockResolvedValueOnce({
        data: { ...mockRun, status: 'completed' },
        error: null,
      })
    const result = await handleRunsComplete(client, config, {
      run: 'imprun_1',
      result: 'completed',
      completionSummary: 'Implementation finished.',
      finalizingExecutionId: 'agex_root',
    })
    expect(completeSpy).toHaveBeenCalledWith(
      'org_test_123',
      'imprun_1',
      {},
      expect.objectContaining({
        result: 'completed',
        completionSummary: 'Implementation finished.',
        finalizingExecutionId: 'agex_root',
      })
    )
    expect(textOf(result)).toContain('[completed]')
  })

  it('run.complete forwards the truthful result declaration', async () => {
    vi.stubEnv('PROJECTS_CALLER_EXECUTION_ID', 'agex_root')
    const completeSpy = vi
      .spyOn(client.delivery.runs, 'complete')
      .mockResolvedValueOnce({
        data: { ...mockRun, status: 'completed', result: 'partial' },
        error: null,
      })
    const result = await handleRunsComplete(client, config, {
      run: 'imprun_1',
      result: 'partial',
      completionSummary: 'Shipped behind a flag; docs pending.',
      finalizingExecutionId: 'agex_root',
    })
    expect(completeSpy).toHaveBeenCalledWith(
      'org_test_123',
      'imprun_1',
      {},
      {
        result: 'partial',
        completionSummary: 'Shipped behind a flag; docs pending.',
        finalizingExecutionId: 'agex_root',
      }
    )
    expect(textOf(result)).toContain('result: partial')
  })

  it('run.complete describes atomic result-aware finalization', () => {
    const calls: Array<{ name: string; def: { description: string } }> = []
    const fakeServer = {
      registerTool: (name: string, def: { description: string }) => {
        calls.push({ name, def })
      },
    }
    registerProjectTools(fakeServer as unknown as McpServer, client, config)
    const complete = calls.find((call) => call.name === 'run.complete')
    expect(complete).toBeDefined()
    expect(complete?.def.description).toContain('lifecycle')
    expect(complete?.def.description).toContain('atomically')
    expect(complete?.def.description).toContain('taskResolutions')
    expect(complete?.def.description).toContain('finalizingExecutionId')
    expect(complete?.def.description).not.toContain('tracking health findings')
    const parsed = runsCompleteSchema.parse({
      run: 'imprun_1',
      result: 'partial',
      completionSummary: 'Shipped behind a flag; docs pending.',
      finalizingExecutionId: 'agex_root',
    })
    expect(parsed.result).toBe('partial')
    expect(parsed.finalizingExecutionId).toBe('agex_root')
  })

  it('does not finalize another Execution supplied by an unbound or mismatched caller', async () => {
    const complete = vi.spyOn(client.delivery.runs, 'complete')
    vi.stubEnv('PROJECTS_CALLER_EXECUTION_ID', '')
    const input = {
      run: 'imprun_1',
      result: 'completed',
      completionSummary: 'Verified.',
      finalizingExecutionId: 'agex_other',
    }
    expect(textOf(await handleRunsComplete(client, config, input))).toContain(
      'missing-caller-identity'
    )
    vi.stubEnv('PROJECTS_CALLER_EXECUTION_ID', 'agex_root')
    expect(textOf(await handleRunsComplete(client, config, input))).toContain(
      'forbidden-capability'
    )
    expect(complete).not.toHaveBeenCalled()
  })

  it('context.run returns the run markdown', async () => {
    const contextSpy = vi
      .spyOn(client.delivery.runs, 'context')
      .mockResolvedValueOnce({
        data: {
          object: 'projects.run-context',
          issue: mockIssue,
          run: mockRun,
          steps: [mockStep],
          briefs: [mockBrief],
          decisions: [mockDecision],
          dependencies: [],
          criteria: [mockCriterion],
          checks: [mockCheck],
          executions: [mockExecution],
          developmentLinks: [],
          verification: {
            openChecks: [],
            openCriteria: [],
            failedChecks: [],
            pendingChecks: [],
          },
          lifecycle: { canTerminate: true, hardBlockers: [] },
          trackingHealth: {
            status: 'complete',
            requirements: [],
            summary: {
              satisfied: 0,
              notRequired: 0,
              pending: 0,
              missing: 0,
              failed: 0,
              unavailable: 0,
            },
          },
          markdown: '# CONSOLE-12 run 1 — First run',
        },
        error: null,
      })
    const result = await handleRunContext(client, config, {
      run: 'imprun_1',
    })
    expect(contextSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1')
    expect(textOf(result)).toBe(
      '# CONSOLE-12 run 1 — First run\nMachines: unavailable'
    )
  })

  it('context.handoff returns the handoff markdown', async () => {
    vi.spyOn(client.delivery.runs, 'handoff').mockResolvedValueOnce({
      data: {
        object: 'projects.run-handoff',
        issue: mockIssue,
        run: mockRun,
        steps: [mockStep],
        briefs: [mockBrief],
        decisions: [mockDecision],
        criteria: [mockCriterion],
        checks: [mockCheck],
        markdown: '# Handoff — CONSOLE-12 run 1',
      },
      error: null,
    })
    const result = await handleRunHandoff(client, config, {
      run: 'imprun_1',
    })
    expect(textOf(result)).toBe('# Handoff — CONSOLE-12 run 1')
  })

  it('run_step.create separates the run from the input', async () => {
    const createSpy = vi
      .spyOn(client.delivery.steps, 'create')
      .mockResolvedValueOnce({ data: mockStep, error: null })
    await handleRunStepsCreate(client, config, {
      run: 'imprun_1',
      key: 'schema',
      title: 'Schema',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      key: 'schema',
      title: 'Schema',
    })
  })

  it('brief.create separates the run from the input', async () => {
    const createSpy = vi
      .spyOn(client.delivery.briefs, 'create')
      .mockResolvedValueOnce({ data: mockBrief, error: null })
    const result = await handleBriefsCreate(client, config, {
      run: 'imprun_1',
      key: 'schema-brief',
      title: 'Schema brief',
      bodyMarkdown: 'Write the Prisma schema.',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      key: 'schema-brief',
      title: 'Schema brief',
      bodyMarkdown: 'Write the Prisma schema.',
    })
    expect(textOf(result)).toContain('schema-brief')
  })

  it('brief.create and brief.update show scope overlap warnings', async () => {
    const withWarnings = {
      ...mockBrief,
      warnings: [
        {
          briefId: 'impbrf_9',
          briefKey: 'other',
          title: 'Other brief',
          phaseNumber: 2,
          paths: ['apps/api/src/a.ts'],
        },
      ],
    }
    vi.spyOn(client.delivery.briefs, 'create').mockResolvedValueOnce({
      data: withWarnings,
      error: null,
    })
    vi.spyOn(client.delivery.briefs, 'update').mockResolvedValueOnce({
      data: withWarnings,
      error: null,
    })
    const created = await handleBriefsCreate(client, config, {
      run: 'imprun_1',
      key: 'schema-brief',
      title: 'Schema brief',
      bodyMarkdown: 'Write it.',
    })
    expect(textOf(created)).toContain(
      "Warning: scope overlaps Phase 2 brief 'Other brief' on apps/api/src/a.ts"
    )
    const updated = await handleBriefsUpdate(client, config, {
      brief: 'impbrf_1',
      title: 'Renamed',
    })
    expect(textOf(updated)).toContain('Warning: scope overlaps')
  })

  it('retains and prints completeness warnings through SDK parsing on brief create and update', async () => {
    const { client: sdkClient, fetchMock } = createClient()
    const brief = { ...mockBrief, missingSections: ['Scope', 'Verification'] }
    fetchMock.mockImplementation(async () =>
      Response.json({ data: brief, error: null })
    )
    const created = await handleBriefsCreate(sdkClient, config, {
      run: 'imprun_1',
      key: brief.key,
      title: brief.title,
      bodyMarkdown: brief.bodyMarkdown,
    })
    const updated = await handleBriefsUpdate(sdkClient, config, {
      brief: brief.id,
      bodyMarkdown: brief.bodyMarkdown,
    })
    for (const result of [created, updated]) {
      expect(result.isError).toBeFalsy()
      expect(textOf(result)).toBe(
        '[dispatched] schema-brief — Schema brief (ID: impbrf_1)\nMissing sections in schema-brief: Scope, Verification. Saved. Add them so someone without your context can do the work.'
      )
      expect(result.structuredContent).toMatchObject({
        brief: { missingSections: brief.missingSections },
      })
    }
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('brief.create passes objective through to the delivery client', async () => {
    const createSpy = vi
      .spyOn(client.delivery.briefs, 'create')
      .mockResolvedValueOnce({ data: mockBrief, error: null })
    await handleBriefsCreate(client, config, {
      run: 'imprun_1',
      key: 'schema-brief',
      title: 'Schema brief',
      bodyMarkdown: 'Write the Prisma schema.',
      objective: 'Ship the schema.',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      key: 'schema-brief',
      title: 'Schema brief',
      bodyMarkdown: 'Write the Prisma schema.',
      objective: 'Ship the schema.',
    })
  })

  it('brief.create and brief.update pass size, parentBriefId, and parentSections through', async () => {
    const createSpy = vi
      .spyOn(client.delivery.briefs, 'create')
      .mockResolvedValueOnce({ data: mockBrief, error: null })
    await handleBriefsCreate(client, config, {
      run: 'imprun_1',
      key: 'child-brief',
      title: 'Child brief',
      bodyMarkdown: 'Implement child.',
      size: 'small',
      parentBriefId: 'impbrf_parent',
      parentSections: ['Contracts', 'Schema'],
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      key: 'child-brief',
      title: 'Child brief',
      bodyMarkdown: 'Implement child.',
      size: 'small',
      parentBriefId: 'impbrf_parent',
      parentSections: ['Contracts', 'Schema'],
    })

    const updateSpy = vi
      .spyOn(client.delivery.briefs, 'update')
      .mockResolvedValueOnce({ data: mockBrief, error: null })
    await handleBriefsUpdate(client, config, {
      brief: 'impbrf_1',
      size: 'medium',
      parentBriefId: 'impbrf_parent_2',
      parentSections: ['Overview'],
    })
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
      size: 'medium',
      parentBriefId: 'impbrf_parent_2',
      parentSections: ['Overview'],
    })
  })

  it('briefs tool descriptions and parameter descriptions match tools.md §Phase 05', () => {
    const calls: Array<{ name: string; def: { description: string } }> = []
    const fakeServer = {
      registerTool: (name: string, def: { description: string }) => {
        calls.push({ name, def })
      },
    }
    registerProjectTools(fakeServer as unknown as McpServer, client, config)
    const createTool = calls.find((c) => c.name === 'brief.create')
    const updateTool = calls.find((c) => c.name === 'brief.update')

    expect(createTool?.def.description).toBe(
      'Create a worker Brief: kind (defaults to implementation), size (small, medium or large), scope, forbidden paths, and optionally a parent Brief when this Brief implements part of a larger one. Size small means a less capable model can do it: every step names its file and function and ends with a check. Pass only its id to the worker, which calls projects_context. Edit a Brief to append a new revision; structural fields lock while a worker is running. Requires projects:write.'
    )
    expect(updateTool?.def.description).toBe(
      'Update a Brief, including its kind and size before execution starts. Requires the projects:write scope.'
    )

    expect(briefsCreateSchema.shape.size.description).toBe(
      'How much judgment and context the Brief needs; routing refuses models that cannot take this size.'
    )
    expect(briefsCreateSchema.shape.parentBriefId.description).toBe(
      'The larger Brief this Brief implements part of.'
    )
    expect(briefsCreateSchema.shape.parentSections.description).toBe(
      'Headings of the parent Brief sections this Brief implements, exactly as written in the parent.'
    )

    expect(briefsUpdateSchema.shape.size.description).toBe(
      'How much judgment and context the Brief needs; routing refuses models that cannot take this size.'
    )
    expect(briefsUpdateSchema.shape.parentBriefId.description).toBe(
      'The larger Brief this Brief implements part of.'
    )
    expect(briefsUpdateSchema.shape.parentSections.description).toBe(
      'Headings of the parent Brief sections this Brief implements, exactly as written in the parent.'
    )
  })

  it('never advertises the standing bucket as the caller’s assigned Issue', async () => {
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: {
        ...mockExecution,
        briefId: null,
        stepId: null,
        parentExecutionId: null,
      },
      error: null,
    })
    vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValue({
      data: mockRun,
      error: null,
    })
    const loadIssue = vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: {
        ...mockIssue,
        identifier: 'INV-235',
        creatorActorId: 'agent-sessions:standing',
      },
      error: null,
    })
    const result = await handleExecutionContext(client, config, {
      execution: mockExecution.id,
    })
    expect(textOf(result)).toContain('No Issue assigned.')
    expect(textOf(result)).not.toContain('INV-235')
    expect(result.structuredContent).toMatchObject({
      context: { issue: null, projectId: mockRun.projectId, unplanned: true },
    })
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: {
        ...mockExecution,
        assignedIssueId: mockIssue.id,
        briefId: null,
        stepId: null,
        parentExecutionId: null,
      },
      error: null,
    })
    loadIssue.mockResolvedValue({ data: mockIssue, error: null })
    const assigned = await handleExecutionContext(client, config, {
      execution: mockExecution.id,
    })
    expect(loadIssue).toHaveBeenLastCalledWith(
      config.organizationId,
      mockIssue.id
    )
    expect(assigned.structuredContent).toMatchObject({
      context: { issue: { id: mockIssue.id }, unplanned: false },
    })
  })

  it.each([
    ['no Issue or Brief', true, null, 'running'],
    ['an Issue only', false, null, 'running'],
    ['a Brief', false, 'impbrf_1', 'running'],
    ['an ended session', true, null, 'completed'],
  ] as const)(
    'answers within its declared schema for a session with %s',
    async (_name, standing, briefId, status) => {
      vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
        data: {
          ...mockExecution,
          briefId,
          stepId: null,
          parentExecutionId: null,
          status,
        },
        error: null,
      })
      vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValue({
        data: mockRun,
        error: null,
      })
      vi.spyOn(client.delivery.briefs, 'retrieve').mockResolvedValue({
        data: mockBrief,
        error: null,
      })
      vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
        data: standing
          ? { ...mockIssue, creatorActorId: 'agent-sessions:standing' }
          : mockIssue,
        error: null,
      })
      const result = await handleExecutionContext(client, config, {
        execution: mockExecution.id,
      })
      const parsed = executionContextOutputSchema.parse(
        result.structuredContent
      )
      // The gateway reads this flag to leave the standing Run out.
      expect(parsed.context.unplanned).toBe(standing)
      expect(textOf(result)).toContain(`Execution ${mockExecution.id}`)
      expect(textOf(result).includes('No Issue assigned.')).toBe(standing)
      expect(textOf(result).includes('Brief: none assigned')).toBe(
        briefId === null
      )
    }
  )

  it('answers when the parent is on a project the session cannot read', async () => {
    const retrieve = vi.spyOn(client.delivery.executions, 'retrieve')
    retrieve.mockResolvedValueOnce({
      data: {
        ...mockExecution,
        briefId: null,
        stepId: null,
        parentExecutionId: 'agex_hidden',
      },
      error: null,
    })
    retrieve.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/execution-not-found', message: 'Not found.' },
    } as Awaited<ReturnType<typeof client.delivery.executions.retrieve>>)
    vi.spyOn(client.delivery.runs, 'retrieve').mockResolvedValue({
      data: mockRun,
      error: null,
    })
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const result = await handleExecutionContext(client, config, {
      execution: mockExecution.id,
    })
    expect(result.isError).toBeFalsy()
    expect(textOf(result)).toContain('Parent: agex_hidden (could not be read)')
  })

  it('context.assignment output stays within 12000 chars for a large fixture', async () => {
    const filler = 'x'.repeat(5000)
    const markdown = formatBrief({
      issue: {
        identifier: mockIssue.identifier,
        title: mockIssue.title,
        description:
          typeof mockIssue.description === 'string'
            ? mockIssue.description
            : null,
      },
      run: {
        number: mockRun.number,
        title: mockRun.title,
        status: mockRun.status,
        strategy: mockRun.strategy,
        baseBranch: mockRun.baseBranch,
        workingBranch: mockRun.workingBranch,
        targets: mockRun.targets,
      },
      steps: Array.from({ length: 30 }, (_, index) => ({
        id: `impstp_${index}`,
        key: `step-${index}`,
        title: `Step ${index} ${filler}`,
        descriptionMarkdown: filler,
        status: 'planned',
        position: index,
      })),
      briefs: Array.from({ length: 30 }, (_, index) => ({
        id: `impbrf_${index}`,
        key: `brief-${index}`,
        title: `Brief ${index} ${filler}`,
        bodyMarkdown: filler,
        status: 'ready',
        stepId: null,
        scopePaths: [`path/${index}`],
        forbiddenPaths: [`forbidden/${index}`],
        recommendedCapability: null,
        position: index,
      })),
      decisions: [
        {
          title: mockDecision.title,
          bodyMarkdown: mockDecision.bodyMarkdown,
          status: mockDecision.status,
        },
      ],
      criteria: Array.from({ length: 40 }, (_, index) => ({
        description: `Criterion ${index} ${filler}`,
        status: 'pending',
        position: index,
      })),
      checks: Array.from({ length: 20 }, (_, index) => ({
        name: `check-${index}`,
        kind: 'unit-test',
        level: 'worker',
        status: 'pending',
        summary: filler,
      })),
    })
    vi.spyOn(client.delivery.briefs, 'attempt').mockResolvedValueOnce({
      data: {
        execution: mockExecution,
        brief: mockBrief,
        attempt: 1,
        created: false,
      },
      error: null,
    })
    vi.spyOn(client.delivery.delegation, 'runtimeUpdate').mockResolvedValueOnce(
      {
        data: { updated: true },
        error: null,
      }
    )
    vi.spyOn(client.delivery.briefs, 'context').mockResolvedValueOnce({
      data: {
        object: 'projects.brief-context',
        issue: mockIssue,
        run: mockRun,
        brief: mockBrief,
        step: mockStep,
        decisions: [mockDecision],
        dependencies: [],
        criteria: [mockCriterion],
        checks: [mockCheck],
        markdown,
      },
      error: null,
    })
    const result = await handleBriefContext(client, config, {
      brief: 'impbrf_1',
    })
    expect(textOf(result).length).toBeLessThanOrEqual(12000)
  })

  it('context.assignment joins the Brief, adopts the execution, updates the pid entry, and falls back to read-only on failure', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'mcp-brief-join-'))
    try {
      const startTime = (await processStartTime(process.pid)) ?? '999'
      const pidEntry = {
        pid: process.pid,
        startTime,
        harness: 'codex' as const,
        nativeSessionId: 'native_1',
        nativeRef: 'codex:native_1',
        executionId: null,
        cwd: homeDir,
        registeredAt: 1,
      }
      await registerPid(homeDir, pidEntry)
      setCurrentSession(undefined)
      setCurrentPidEntry(pidEntry, homeDir)
      vi.stubEnv('PROJECTS_PARENT_SESSION', 'claude-code:parent_sess')

      const attemptSpy = vi
        .spyOn(client.delivery.briefs, 'attempt')
        .mockResolvedValueOnce({
          data: {
            execution: { ...mockExecution, id: 'agex_joined' },
            brief: mockBrief,
            attempt: 2,
            created: true,
          },
          error: null,
        })
      const runtimeSpy = vi
        .spyOn(client.delivery.delegation, 'runtimeUpdate')
        .mockResolvedValueOnce({
          data: { updated: true },
          error: null,
        })
      const attemptsList = [
        {
          attempt: 1,
          executionId: 'agex_prev',
          status: 'failed' as const,
          runtimeStatus: 'exited' as const,
          terminationReason: 'error' as const,
          reportId: null,
          reportStatus: null,
          reportSummary: 'Hit error',
          startedAt: 1700000000,
          completedAt: 1700000050,
        },
      ]
      const contextSpy = vi
        .spyOn(client.delivery.briefs, 'context')
        .mockResolvedValueOnce({
          data: {
            object: 'projects.brief-context',
            issue: mockIssue,
            run: mockRun,
            brief: mockBrief,
            step: mockStep,
            decisions: [mockDecision],
            dependencies: [],
            criteria: [mockCriterion],
            checks: [mockCheck],
            attempts: attemptsList,
            markdown: '# Brief context',
          },
          error: null,
        })

      const joined = await handleBriefContext(client, config, {
        brief: 'impbrf_1',
      })
      expect(attemptSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
        requireBriefRun: true,
        sessionId: undefined,
        nativeRef: 'codex:native_1',
        parent: { nativeRef: 'claude-code:parent_sess' },
      })
      expect(contextSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
        executionId: 'agex_joined',
      })
      expect(getCurrentSession()).toBe('agex_joined')
      expect(runtimeSpy).toHaveBeenCalledWith('org_test_123', 'agex_joined', {
        runtimeStatus: 'connected',
      })
      const updatedEntry = await readPidEntry(homeDir, process.pid)
      expect(updatedEntry?.executionId).toBe('agex_joined')
      expect(joined.structuredContent).toEqual(
        expect.objectContaining({
          executionId: 'agex_joined',
          attempt: 2,
          attempts: attemptsList,
        })
      )
      expect(joined.structuredContent).not.toHaveProperty('sessionId')

      vi.spyOn(client.delivery.briefs, 'attempt').mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/not-found',
          message: 'attempt endpoint unavailable',
        },
      } as never)
      const fallbackContextSpy = vi
        .spyOn(client.delivery.briefs, 'context')
        .mockResolvedValueOnce({
          data: {
            object: 'projects.brief-context',
            issue: mockIssue,
            run: mockRun,
            brief: mockBrief,
            step: mockStep,
            decisions: [mockDecision],
            dependencies: [],
            criteria: [mockCriterion],
            checks: [mockCheck],
            markdown: 'x'.repeat(12000),
          },
          error: null,
        })
      const fallback = await handleBriefContext(client, config, {
        brief: 'impbrf_1',
      })
      expect(fallbackContextSpy).toHaveBeenCalledWith(
        'org_test_123',
        'impbrf_1',
        {}
      )
      expect(textOf(fallback)).toContain(
        'Warning: 876 could not complete the Brief join; assignment context is still available.'
      )
      expect(textOf(fallback).length).toBeLessThanOrEqual(12000)
    } finally {
      setCurrentPidEntry(null)
      setCurrentSession(undefined)
      await rm(homeDir, { recursive: true, force: true })
    }
  })

  it('refuses an inherited execution on a different Run without using it as a parent', async () => {
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_inherited')
    vi.stubEnv('PROJECTS_BRIEF_ID', 'impbrf_inherited')
    const message =
      'Session agex_inherited is on a different Run. Start a separate worker.'
    const attempt = vi
      .spyOn(client.delivery.briefs, 'attempt')
      .mockResolvedValue({
        data: null,
        error: { code: 'projects/brief-attempt-run-conflict', message },
      } as never)
    const context = vi.spyOn(client.delivery.briefs, 'context')

    const result = await handleBriefContext(client, config, {
      brief: 'impbrf_1',
    })

    expect(attempt).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
      requireBriefRun: true,
      sessionId: 'agex_inherited',
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(message)
    expect(context).not.toHaveBeenCalled()
  })

  it('context.assignment does not rebind parent session or PID entry when joining a Brief on a shared MCP connection (PROJ-158)', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'mcp-brief-shared-'))
    try {
      const startTime = (await processStartTime(process.pid)) ?? '999'
      const pidEntry = {
        pid: process.pid,
        startTime,
        harness: 'claude-code' as const,
        nativeSessionId: 'native_parent',
        nativeRef: 'claude-code:native_parent',
        executionId: 'agex_parent',
        cwd: homeDir,
        registeredAt: 1,
      }
      await registerPid(homeDir, pidEntry)
      setCurrentSession('agex_parent')
      setCurrentPidEntry(pidEntry, homeDir)

      const attemptSpy = vi
        .spyOn(client.delivery.briefs, 'attempt')
        .mockResolvedValueOnce({
          data: {
            execution: { ...mockExecution, id: 'agex_subagent_1' },
            brief: mockBrief,
            attempt: 1,
            created: true,
          },
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            execution: { ...mockExecution, id: 'agex_subagent_1' },
            brief: mockBrief,
            attempt: 1,
            created: false,
          },
          error: null,
        })
      vi.spyOn(client.delivery.delegation, 'runtimeUpdate').mockResolvedValue({
        data: { updated: true },
        error: null,
      })
      vi.spyOn(client.delivery.briefs, 'context').mockResolvedValue({
        data: {
          object: 'projects.brief-context',
          issue: mockIssue,
          run: mockRun,
          brief: mockBrief,
          step: mockStep,
          decisions: [],
          dependencies: [],
          criteria: [],
          checks: [],
          attempts: [],
          markdown: '# Subagent brief',
        },
        error: null,
      })

      const first = await handleBriefContext(client, config, {
        brief: 'impbrf_1',
      })
      expect(first.isError).toBeFalsy()
      expect(attemptSpy).toHaveBeenNthCalledWith(
        1,
        'org_test_123',
        'impbrf_1',
        {
          requireBriefRun: true,
          parent: { sessionId: 'agex_parent' },
        }
      )
      expect(getCurrentSession()).toBe('agex_parent')
      expect((await readPidEntry(homeDir, process.pid))?.executionId).toBe(
        'agex_parent'
      )
      expect(textOf(first)).toContain('session: agex_subagent_1')
      expect(textOf(first)).toContain('execution: agex_subagent_1')
      expect(first.structuredContent).toEqual(
        expect.objectContaining({
          executionId: 'agex_subagent_1',
        })
      )
      expect(first.structuredContent).not.toHaveProperty('sessionId')

      // Repeat context call for the same Brief reuses the live child idempotently without rebinding parent.
      const second = await handleBriefContext(client, config, {
        brief: 'impbrf_1',
      })
      expect(second.isError).toBeFalsy()
      expect(attemptSpy).toHaveBeenNthCalledWith(
        2,
        'org_test_123',
        'impbrf_1',
        {
          requireBriefRun: true,
          sessionId: 'agex_subagent_1',
        }
      )
      expect(getCurrentSession()).toBe('agex_parent')
    } finally {
      setCurrentPidEntry(null)
      setCurrentSession(undefined)
      await rm(homeDir, { recursive: true, force: true })
    }
  })

  it('spawns a child under the managed orchestrator session and ignores grandparent lineage on shared connections (Finding 7)', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'mcp-brief-orch-'))
    const prevGrandparent = process.env.PROJECTS_PARENT_EXECUTION_ID
    try {
      process.env.PROJECTS_PARENT_EXECUTION_ID = 'agex_grandparent'
      const attemptSpy = vi
        .spyOn(client.delivery.briefs, 'attempt')
        .mockResolvedValue({
          data: {
            execution: { ...mockExecution, id: 'agex_sub_orch' },
            brief: mockBrief,
            attempt: 1,
            created: true,
          },
          error: null,
        })
      vi.spyOn(client.delivery.delegation, 'runtimeUpdate').mockResolvedValue({
        data: { updated: true },
        error: null,
      })
      vi.spyOn(client.delivery.briefs, 'context').mockResolvedValue({
        data: {
          object: 'projects.brief-context',
          issue: mockIssue,
          run: mockRun,
          brief: mockBrief,
          step: mockStep,
          decisions: [],
          dependencies: [],
          criteria: [],
          checks: [],
          attempts: [],
          markdown: '# Managed orchestrator child brief',
        },
        error: null,
      })

      const managedOrchConfig = {
        ...config,
        principal: {
          role: 'orchestrator' as const,
          grant: {
            executionId: 'agex_managed_orch',
            projectId: 'prj_1',
            runId: 'imprun_1',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 4_000_000_000,
        },
      }
      const res = await handleBriefContext(client, managedOrchConfig, {
        brief: 'impbrf_child',
      })
      expect(res.isError).toBeFalsy()
      // Must attach child to agex_managed_orch, NOT grandparent lineage and NOT rebinding agex_managed_orch.
      expect(attemptSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_child', {
        requireBriefRun: true,
        parent: { sessionId: 'agex_managed_orch' },
      })
      expect(res.structuredContent).toEqual(
        expect.objectContaining({ executionId: 'agex_sub_orch' })
      )
    } finally {
      if (prevGrandparent === undefined)
        delete process.env.PROJECTS_PARENT_EXECUTION_ID
      else process.env.PROJECTS_PARENT_EXECUTION_ID = prevGrandparent
      setCurrentSession(undefined)
      await rm(homeDir, { recursive: true, force: true })
    }
  })

  it('handleBriefContext passes { executionId: <joined id> } to briefs.context when the join succeeds, and {} when it fails', async () => {
    try {
      const attemptSpy = vi
        .spyOn(client.delivery.briefs, 'attempt')
        .mockResolvedValueOnce({
          data: {
            execution: { ...mockExecution, id: 'agex_custom_joined' },
            brief: mockBrief,
            attempt: 1,
            created: true,
          },
          error: null,
        })
      const contextSpy = vi
        .spyOn(client.delivery.briefs, 'context')
        .mockResolvedValueOnce({
          data: {
            object: 'projects.brief-context',
            issue: mockIssue,
            run: mockRun,
            brief: mockBrief,
            step: mockStep,
            decisions: [],
            dependencies: [],
            criteria: [],
            checks: [],
            attempts: [],
            markdown: '# Brief context',
          },
          error: null,
        })

      await handleBriefContext(client, config, { brief: 'impbrf_1' })
      expect(attemptSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
        requireBriefRun: true,
        sessionId: undefined,
      })
      expect(contextSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
        executionId: 'agex_custom_joined',
      })
      expect(getCurrentSession()).toBe('agex_custom_joined')

      // Failure case 1: attempt endpoint returns an error object
      setCurrentSession(undefined)
      const errorAttemptSpy = vi
        .spyOn(client.delivery.briefs, 'attempt')
        .mockResolvedValueOnce({
          data: null,
          error: { code: 'projects/not-found', message: 'attempt failed' },
        } as never)
      const fallbackContextSpy = vi
        .spyOn(client.delivery.briefs, 'context')
        .mockResolvedValueOnce({
          data: {
            object: 'projects.brief-context',
            issue: mockIssue,
            run: mockRun,
            brief: mockBrief,
            step: mockStep,
            decisions: [],
            dependencies: [],
            criteria: [],
            checks: [],
            attempts: [],
            markdown: '# Fallback brief context',
          },
          error: null,
        })

      await handleBriefContext(client, config, { brief: 'impbrf_1' })
      expect(errorAttemptSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
        requireBriefRun: true,
        sessionId: undefined,
      })
      expect(fallbackContextSpy).toHaveBeenCalledWith(
        'org_test_123',
        'impbrf_1',
        {}
      )

      // Failure case 2: attempt rejects with an exception
      setCurrentSession(undefined)
      const rejectAttemptSpy = vi
        .spyOn(client.delivery.briefs, 'attempt')
        .mockRejectedValueOnce(new Error('network error'))
      const rejectFallbackContextSpy = vi
        .spyOn(client.delivery.briefs, 'context')
        .mockResolvedValueOnce({
          data: {
            object: 'projects.brief-context',
            issue: mockIssue,
            run: mockRun,
            brief: mockBrief,
            step: mockStep,
            decisions: [],
            dependencies: [],
            criteria: [],
            checks: [],
            attempts: [],
            markdown: '# Reject fallback brief context',
          },
          error: null,
        })

      await handleBriefContext(client, config, { brief: 'impbrf_1' })
      expect(rejectAttemptSpy).toHaveBeenCalledWith(
        'org_test_123',
        'impbrf_1',
        {
          requireBriefRun: true,
          sessionId: undefined,
        }
      )
      expect(rejectFallbackContextSpy).toHaveBeenCalledWith(
        'org_test_123',
        'impbrf_1',
        {}
      )
    } finally {
      setCurrentSession(undefined)
      setCurrentPidEntry(null)
    }
  })

  it('forwards allowOpenDecisions: true from handleBriefContext and handleExecutionCreate', async () => {
    const attemptSpy = vi
      .spyOn(client.delivery.briefs, 'attempt')
      .mockResolvedValueOnce({
        data: {
          execution: { ...mockExecution, id: 'agex_override_join' },
          brief: mockBrief,
          attempt: 1,
          created: true,
        },
        error: null,
      })
    vi.spyOn(client.delivery.briefs, 'context').mockResolvedValueOnce({
      data: {
        object: 'projects.brief-context',
        issue: mockIssue,
        run: mockRun,
        brief: mockBrief,
        step: mockStep,
        decisions: [],
        dependencies: [],
        criteria: [],
        checks: [],
        attempts: [],
        markdown: '# Brief context',
      },
      error: null,
    })

    const briefRes = await handleBriefContext(client, config, {
      brief: 'impbrf_1',
      allowOpenDecisions: true,
    })
    expect(briefRes.isError).toBeFalsy()
    expect(attemptSpy).toHaveBeenCalledWith(
      'org_test_123',
      'impbrf_1',
      expect.objectContaining({ allowOpenDecisions: true })
    )

    const createExecSpy = vi
      .spyOn(client.delivery.executions, 'create')
      .mockResolvedValueOnce({
        data: mockExecution,
        error: null,
      })
    const execRes = await handleExecutionCreate(client, config, {
      run: 'imprun_1',
      role: 'implementer',
      briefId: 'impbrf_1',
      allowOpenDecisions: true,
    })
    expect(execRes.isError).toBeFalsy()
    expect(createExecSpy).toHaveBeenCalledWith(
      'org_test_123',
      'imprun_1',
      expect.objectContaining({
        role: 'implementer',
        briefId: 'impbrf_1',
        allowOpenDecisions: true,
      })
    )
  })

  it('decision.create records the decision', async () => {
    const createSpy = vi
      .spyOn(client.delivery.decisions, 'create')
      .mockResolvedValueOnce({ data: mockDecision, error: null })
    const result = await handleDecisionsCreate(client, config, {
      run: 'imprun_1',
      title: 'Use BigInt timestamps',
      bodyMarkdown: 'Unix seconds as BigInt.',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      title: 'Use BigInt timestamps',
      bodyMarkdown: 'Unix seconds as BigInt.',
    })
    expect(textOf(result)).toContain('Use BigInt timestamps')
  })

  it('decision.update surfaces the human-approval policy error', async () => {
    vi.spyOn(client.delivery.decisions, 'update').mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/decision-approval-required',
        message: 'This project requires a person to approve decisions.',
      },
    } as never)
    const result = await handleDecisionsUpdate(client, config, {
      decision: 'impdec_1',
      status: 'accepted',
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(
      'This project requires a person to approve decisions.'
    )
  })

  it('records outside work without starting a runtime or performing verification', async () => {
    const record = vi
      .spyOn(client.delivery.executions, 'recordExternal')
      .mockResolvedValueOnce({ data: mockExecution, error: null })
    const result = await handleExecutionRecordExternal(client, config, {
      run: 'imprun_1',
      issueId: 'iss_1',
      harness: 'codex-cloud',
      model: 'Reported model',
      pullRequestUrl: 'https://github.com/Org/Repo/pull/7?x=1',
      reportMarkdown: 'PR review handoff',
    })
    expect(result.isError).toBeFalsy()
    expect(record).toHaveBeenCalledWith(
      'org_test_123',
      'imprun_1',
      expect.objectContaining({
        pullRequestUrl: 'https://github.com/org/repo/pull/7',
        reportMarkdown: 'PR review handoff',
      })
    )
  })

  it('execution.create records the execution', async () => {
    const createSpy = vi
      .spyOn(client.delivery.executions, 'create')
      .mockResolvedValueOnce({ data: mockExecution, error: null })
    const result = await handleExecutionCreate(client, config, {
      run: 'imprun_1',
      role: 'implementer',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      role: 'implementer',
    })
    expect(textOf(result)).toContain('implementer')
    expect(textOf(result)).toContain('via openrouter')
  })

  it('execution.create passes the route through', async () => {
    const createSpy = vi
      .spyOn(client.delivery.executions, 'create')
      .mockResolvedValueOnce({ data: mockExecution, error: null })
    const result = await handleExecutionCreate(client, config, {
      run: 'imprun_1',
      role: 'implementer',
      harnessKey: 'codex-cli',
      routeKey: 'muse',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      routeKey: 'muse',
    })
    expect(result.isError).toBeUndefined()
  })

  it('execution.update passes the route through', async () => {
    const updateSpy = vi
      .spyOn(client.delivery.executions, 'update')
      .mockResolvedValueOnce({ data: mockExecution, error: null })
    const result = await handleExecutionUpdate(client, config, {
      execution: 'agex_1',
      routeKey: 'muse',
    })
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'agex_1', {
      routeKey: 'muse',
    })
    expect(result.isError).toBeUndefined()
  })

  it('execution.update passes the concurrency guard through', async () => {
    const updateSpy = vi
      .spyOn(client.delivery.executions, 'update')
      .mockResolvedValueOnce({ data: mockExecution, error: null })
    const result = await handleExecutionUpdate(client, config, {
      execution: 'agex_1',
      status: 'completed',
      expectedUpdatedAt: 1791824000,
    })
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'agex_1', {
      status: 'completed',
      expectedUpdatedAt: 1791824000,
    })
    expect(result.isError).toBeUndefined()
  })

  it('execution_report submits the report', async () => {
    const reportSpy = vi
      .spyOn(client.delivery.executions, 'report')
      .mockResolvedValueOnce({ data: mockExecution, error: null })
    await handleExecutionReport(client, config, {
      execution: 'agex_1',
      reportResult: 'completed',
      reportSummary: 'Done.',
    })
    expect(reportSpy).toHaveBeenCalledWith('org_test_123', 'agex_1', {
      reportResult: 'completed',
      reportSummary: 'Done.',
    })
  })

  it('execution.create passes sourceRef through for idempotency', async () => {
    const createSpy = vi
      .spyOn(client.delivery.executions, 'create')
      .mockResolvedValueOnce({ data: mockExecution, error: null })
    await handleExecutionCreate(client, config, {
      run: 'imprun_1',
      role: 'implementer',
      sourceRef: 'codex:run-xyz',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      role: 'implementer',
      sourceRef: 'codex:run-xyz',
    })
  })

  it('execution_report.list passes filters through', async () => {
    const listSpy = vi
      .spyOn(client.delivery.reports, 'list')
      .mockResolvedValueOnce({ data: mockReportList, error: null })
    const result = await handleExecutionReportsList(client, config, {
      kind: 'implementation',
      status: 'final',
      limit: 10,
    })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      kind: 'implementation',
      status: 'final',
      limit: 10,
    })
    expect(textOf(result)).toContain('Variant inventory implementation')
  })

  it('limits delegated report lists to their Run', async () => {
    const listSpy = vi
      .spyOn(client.delivery.reports, 'list')
      .mockResolvedValue({ data: mockReportList, error: null })
    const delegated = {
      ...config,
      principal: {
        role: 'worker' as const,
        grant: { runId: 'run_own' },
        capabilities: null,
        expiresAt: 9999999999,
      },
    }
    await handleExecutionReportsList(client, delegated, { limit: 10 })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      limit: 10,
      runId: 'run_own',
    })
    listSpy.mockClear()
    await handleExecutionReportsList(client, delegated, { runId: 'run_other' })
    expect(listSpy).not.toHaveBeenCalled()
  })

  it('execution_report.get retrieves the report', async () => {
    const retrieveSpy = vi
      .spyOn(client.delivery.reports, 'retrieve')
      .mockResolvedValueOnce({ data: mockReport, error: null })
    const result = await handleExecutionReportGet(client, config, {
      report: 'agexrpt_1',
    })
    expect(retrieveSpy).toHaveBeenCalledWith('org_test_123', 'agexrpt_1')
    expect(textOf(result)).toContain('agexrpt_1')
    expect(textOf(result)).toContain(
      'Implemented inventory tracking and tests.'
    )
    expect(textOf(result)).toContain('## Completed\n- API contracts')
  })

  it('execution.report creates a first-class report', async () => {
    const createSpy = vi
      .spyOn(client.delivery.executions.reports, 'create')
      .mockResolvedValueOnce({ data: mockReport, error: null })
    const result = await handleExecutionReportSubmit(client, config, {
      execution: 'agex_1',
      bodyMarkdown: '## Completed\n- API contracts',
      status: 'final',
      result: 'completed',
      sourceRef: 'codex-run-123:final',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'agex_1', {
      bodyMarkdown: '## Completed\n- API contracts',
      status: 'final',
      result: 'completed',
      sourceRef: 'codex-run-123:final',
    })
    expect(textOf(result)).toContain('agexrpt_1')
    expect(textOf(result)).toContain(
      'The report is saved. Nothing more has to be filed.'
    )
    expect(textOf(result)).not.toContain('Report check (does not block):')
  })

  it('execution.report ends with the Documentation requirement line from the Run', async () => {
    vi.spyOn(
      client.delivery.executions.reports,
      'create'
    ).mockResolvedValueOnce({ data: mockReport, error: null })
    vi.spyOn(client.agentSessions, 'retrieveStatus').mockResolvedValueOnce({
      data: { runId: 'run_1' },
      error: null,
    } as never)
    const context = vi.spyOn(client.delivery.runs, 'context')
    context.mockResolvedValueOnce({
      data: {
        trackingHealth: {
          requirements: [
            {
              kind: 'documentation',
              state: 'pending',
              reason:
                'Docs: 1 pages are missing required fields. Next: docs.write for module:api/x.',
            },
          ],
        },
      },
      error: null,
    } as never)
    const result = await handleExecutionReportSubmit(client, config, {
      execution: 'agex_1',
      bodyMarkdown: '## Completed\n- API contracts',
      status: 'final',
      result: 'completed',
    })
    expect(context).toHaveBeenCalledWith('org_test_123', 'run_1')
    expect(
      textOf(result).endsWith(
        '\nDocs: 1 pages are missing required fields. Next: docs.write for module:api/x.'
      )
    ).toBe(true)
  })

  it('execution.report appends findings paragraph when findings are returned', async () => {
    const reportWithFindings: ExecutionReport = {
      ...mockReport,
      findings: [
        {
          code: 'missing-required',
          sectionKey: 'not-done',
          text: 'Missing: Not done.',
        },
      ],
    }
    vi.spyOn(
      client.delivery.executions.reports,
      'create'
    ).mockResolvedValueOnce({
      data: reportWithFindings,
      error: null,
    })
    const result = await handleExecutionReportSubmit(client, config, {
      execution: 'agex_1',
      bodyMarkdown: '## Summary\nDone',
      status: 'final',
      result: 'completed',
    })
    expect(textOf(result)).toContain(
      '\n\nReport check (does not block): Missing: Not done.'
    )
  })

  it('execution.report tool description matches tools.md contract', () => {
    const calls: Array<{ name: string; def: { description: string } }> = []
    const fakeServer = {
      registerTool: (name: string, def: { description: string }) => {
        calls.push({ name, def })
      },
    }
    registerProjectTools(fakeServer as unknown as McpServer, client, config)
    const tool = calls.find((c) => c.name === 'execution.report')
    expect(tool).toBeDefined()
    expect(tool?.def.description).toBe(
      'Attach a written report to a session Execution and its Run, never a new Issue. Set execution to the session id. Delegated units submit status=final with result before projects_session end. The report follows the report contract from projects_context; use headings that fit the work. The result lists anything the contract expects that the report seems to lack; it never blocks. Retrying the same sourceRef returns the existing report. Requires projects:write.'
    )
  })

  it('verification.create records the check', async () => {
    const createSpy = vi
      .spyOn(client.delivery.verifications, 'create')
      .mockResolvedValueOnce({ data: mockCheck, error: null })
    const result = await handleVerificationCreate(client, config, {
      run: 'imprun_1',
      name: 'typecheck',
      kind: 'typecheck',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      name: 'typecheck',
      kind: 'typecheck',
    })
    expect(textOf(result)).toContain('typecheck')
  })

  it('verification.update forwards check results', async () => {
    vi.spyOn(client.delivery.verifications, 'retrieve').mockResolvedValue({
      data: mockCheck,
      error: null,
    })
    const updateSpy = vi
      .spyOn(client.delivery.verifications, 'update')
      .mockResolvedValueOnce({ data: mockCheck, error: null })
    await handleVerificationUpdate(client, config, {
      check: 'verchk_1',
      status: 'passed',
    })
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'verchk_1', {
      status: 'passed',
    })
  })

  it('verification.create and verification.update forward evidence fields and format output', async () => {
    const evidencedCheck: Verification = {
      ...mockCheck,
      fingerprint: 'sha256:fp_abc',
      machineId: 'mch_1',
      exitCode: 0,
      startedAt: 1788400090,
      finishedAt: 1788400100,
      toolchain: {
        node: 'v22.14.0',
        pnpm: '10.6.0',
        platform: 'linux-x64',
      },
      outputDigest: 'sha256:out_xyz',
      fresh: true,
    }
    const createSpy = vi
      .spyOn(client.delivery.verifications, 'create')
      .mockResolvedValueOnce({ data: evidencedCheck, error: null })
    const created = await handleVerificationCreate(client, config, {
      run: 'imprun_1',
      name: 'typecheck',
      kind: 'typecheck',
      status: 'passed',
      fingerprint: 'sha256:fp_abc',
      machineId: 'mch_1',
      exitCode: 0,
      startedAt: 1788400090,
      finishedAt: 1788400100,
      toolchain: {
        node: 'v22.14.0',
        pnpm: '10.6.0',
        platform: 'linux-x64',
      },
      outputDigest: 'sha256:out_xyz',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      name: 'typecheck',
      kind: 'typecheck',
      status: 'passed',
      fingerprint: 'sha256:fp_abc',
      machineId: 'mch_1',
      exitCode: 0,
      startedAt: 1788400090,
      finishedAt: 1788400100,
      toolchain: {
        node: 'v22.14.0',
        pnpm: '10.6.0',
        platform: 'linux-x64',
      },
      outputDigest: 'sha256:out_xyz',
    })
    expect(textOf(created)).toContain('fingerprint=sha256:fp_abc')
    expect(textOf(created)).toContain('fresh=true')
    expect(textOf(created)).toContain('exitCode=0')
    expect(textOf(created)).toContain('machineId=mch_1')
    expect(textOf(created)).toContain('outputDigest=sha256:out_xyz')

    vi.spyOn(client.delivery.verifications, 'retrieve').mockResolvedValue({
      data: mockCheck,
      error: null,
    })
    const updateSpy = vi
      .spyOn(client.delivery.verifications, 'update')
      .mockResolvedValueOnce({ data: evidencedCheck, error: null })
    await handleVerificationUpdate(client, config, {
      check: 'verchk_1',
      status: 'could-not-run',
      exitCode: 75,
      machineId: 'mch_1',
    })
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'verchk_1', {
      status: 'could-not-run',
      exitCode: 75,
      machineId: 'mch_1',
    })
  })

  it('development policy tools report and forward verificationReuse', async () => {
    const policy: DevelopmentTrackingPolicy = {
      object: 'projects.development-tracking-policy',
      id: 'dtp_1',
      tenantId: 'tnt_123',
      projectId: 'prj_console',
      closePolicy: 'on-run-complete',
      startedStateId: null,
      completedStateId: null,
      trackingMode: 'standard',
      planPolicy: 'on-demand',
      nativeTaskSync: false,
      briefPolicy: 'delegated-only',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'ask-on-change',
      docsEnforcementPolicy: 'advisory',
      docsRigor: 'lightweight',
      docsSignoffPolicy: 'off',
      reconciliationPolicy: 'recommended',
      developmentLinkPolicy: 'when-known',
      decisionApproval: 'agent',
      childResultVisibility: 'summary',
      repositoryBootstrapPolicy: 'link-if-known',
      transcriptCapture: 'off',
      traceCapture: 'off',
      captureMainAgent: true,
      captureSubagents: true,
      transcriptRetentionDays: null,
      traceRetentionDays: null,
      captureToolPayloads: false,
      workItemRoles: {},
      verificationReuse: 'never',
      executionRules: [],
      liveCapture: 'tool-metadata',
      createdAt: 1788400000,
      updatedAt: 1788400100,
    }
    vi.spyOn(client.delivery.policy, 'retrieve').mockResolvedValueOnce({
      data: policy,
      error: null,
    })
    const fetched = await handleDevelopmentPolicyGet(client, config, {
      project: 'CONSOLE',
    })
    expect(textOf(fetched)).toContain('verificationReuse=never')

    const updateSpy = vi
      .spyOn(client.delivery.policy, 'update')
      .mockResolvedValueOnce({
        data: { ...policy, verificationReuse: 'allowed' },
        error: null,
      })
    const updated = await handleDevelopmentPolicyUpdate(client, config, {
      project: 'CONSOLE',
      verificationReuse: 'allowed',
    })
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE', {
      verificationReuse: 'allowed',
    })
    expect(textOf(updated)).toContain('verificationReuse=allowed')
  })

  it('development_policy.update forwards execution rules and reports their count', async () => {
    const rules = [
      {
        match: { paths: ['apps/api/src/billing/**'] },
        require: {
          providers: { allow: ['anthropic', 'openai'] },
          reviewer: {
            modelFamilies: ['claude-opus*'],
            independent: true as const,
          },
        },
        reason: 'Billing code stays with frontier providers.',
      },
    ]
    const updateSpy = vi
      .spyOn(client.delivery.policy, 'update')
      .mockResolvedValueOnce({
        data: {
          projectId: 'prj_1',
          trackingMode: 'standard',
          verificationReuse: 'allowed',
          executionRules: rules,
        } as never,
        error: null,
      })
    const updated = await handleDevelopmentPolicyUpdate(client, config, {
      project: 'CONSOLE',
      executionRules: rules,
    })
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE', {
      executionRules: rules,
    })
    expect(textOf(updated)).toContain('executionRules=1')

    const rejected = await handleDevelopmentPolicyUpdate(client, config, {
      project: 'CONSOLE',
      executionRules: [{ require: {}, reason: '' }],
    })
    expect(rejected.isError).toBe(true)
  })

  it('acceptance_criteria.list scopes criteria to the issue', async () => {
    const listSpy = vi
      .spyOn(client.delivery.acceptanceCriteria, 'list')
      .mockResolvedValueOnce({
        data: listEnvelope([mockCriterion]),
        error: null,
      })
    const result = await handleAcceptanceCriteriaList(client, config, {
      ref: 'CONSOLE-12',
    })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12')
    expect(textOf(result)).toContain('Schema validates')
  })

  it('acceptance_criteria.create separates the issue ref from the input', async () => {
    const createSpy = vi
      .spyOn(client.delivery.acceptanceCriteria, 'create')
      .mockResolvedValueOnce({ data: mockCriterion, error: null })
    await handleAcceptanceCriteriaCreate(client, config, {
      ref: 'CONSOLE-12',
      description: 'Schema validates',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      description: 'Schema validates',
    })
  })

  it('run_task.list includes the selected run attempt', async () => {
    const listSpy = vi
      .spyOn(client.delivery.tasks, 'list')
      .mockResolvedValueOnce({ data: listEnvelope([]), error: null })
    const result = await handleRunTasksList(client, config, {
      run: 'imprun_1',
    })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1')
    expect(textOf(result)).toBe('No implementation tasks found.')
  })

  it('run_task.list requires exactly one issue or run scope', async () => {
    const result = await handleRunTasksList(client, config, {
      issue: 'CONSOLE-12',
      run: 'imprun_1',
    })
    expect(result.isError).toBe(true)
  })

  it('rejects unknown arguments on delivery tools', async () => {
    const result = await handleRunsList(client, config, {
      issue: 'CONSOLE-12',
      unexpectedField: true,
    })
    expect(result.isError).toBe(true)
  })
})

describe('issue_development_link.create', () => {
  const { client } = createClient()

  it('sends the issue ref in the path and never in the strict API body', async () => {
    const { handleIssueDevelopmentLink } = await import('./handlers.js')
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const createSpy = vi
      .spyOn(client.developmentLinks, 'create')
      .mockResolvedValueOnce({
        data: {
          object: 'development-link',
          id: 'devlnk_1',
          tenantId: 'tnt_123',
          workItemId: 'iss_123',
          kind: 'pull-request',
          url: 'https://github.com/example/example-repo/pull/727',
          label: '#727',
          externalId: null,
          state: null,
          runId: null,
          executionId: null,
          repositoryId: null,
          codePullRequestId: null,
          tier: null,
          referenceSource: null,
          metadata: null,
          createdAt: 1,
          updatedAt: 1,
        },
        error: null,
      })

    const result = await handleIssueDevelopmentLink(client, config, {
      ref: 'SHOP-1',
      kind: 'pull-request',
      url: 'https://github.com/example/example-repo/pull/727',
      label: '#727',
      runId: 'imprun_1',
      executionId: 'agex_1',
      repositoryId: 'repo_1',
    })

    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'SHOP-1', {
      kind: 'pull-request',
      url: 'https://github.com/example/example-repo/pull/727',
      label: '#727',
      runId: 'imprun_1',
      executionId: 'agex_1',
      repositoryId: 'repo_1',
    })
    expect(textOf(result)).toBe('pull-request: #727')
  })
})

describe('ai catalogue tools', () => {
  const { client } = createClient()
  useIsolatedDeliveryEnv()

  it('ai_catalog_model.list maps reasoning filter to supportsReasoning', async () => {
    const listSpy = vi
      .spyOn(client.delivery.catalog, 'models')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: 0,
          url: '/ai-catalog/models',
        },
        error: null,
      })
    await handleAiCatalogModelsList(client, config, {
      provider: 'openai',
      reasoning: 'true',
    })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      provider: 'openai',
      supportsReasoning: true,
    })
  })

  it('ai_catalog_runtime_options.get exposes typed provider origin', async () => {
    const runtimeOptions = vi
      .spyOn(client.delivery.catalog, 'runtimeOptions')
      .mockResolvedValueOnce({
        data: {
          harness: 'codex-cli',
          model: 'gpt-6-astra',
          route: null,
          source: 'provider',
          descriptors: [
            {
              semanticKey: 'reasoning.effort',
              rawKey: 'reasoning_effort',
              type: 'select',
              options: ['low', 'medium', 'high', 'xhigh', 'max'],
            },
            {
              semanticKey: 'reasoning.enabled',
              rawKey: 'thinking',
              type: 'boolean',
              defaultValue: true,
            },
            {
              semanticKey: 'reasoning.token-budget',
              rawKey: 'budget',
              type: 'integer',
              min: 0,
              max: 16000,
              defaultValue: 8000,
            },
          ],
        },
        error: null,
      })
    const result = await handleAiCatalogRuntimeOptionsGet(client, config, {
      harness: 'codex-cli',
      model: 'gpt-6-astra',
    })
    expect(runtimeOptions).toHaveBeenCalledWith('org_test_123', {
      harness: 'codex-cli',
      model: 'gpt-6-astra',
    })
    expect(result.structuredContent).toMatchObject({
      source: 'provider',
      descriptors: [
        { type: 'select' },
        { type: 'boolean', defaultValue: true },
        { type: 'integer', defaultValue: 8000 },
      ],
    })
  })

  it('ai_catalog_harness.get retrieves the harness', async () => {
    vi.spyOn(client.delivery.catalog, 'harness').mockResolvedValueOnce({
      data: {
        object: 'projects.ai-harness',
        id: 'aihar_1',
        key: 'codex-cli',
        name: 'Codex CLI',
        iconKey: null,
        providerKey: null,
        capabilities: [],
        createdAt: 1788400000,
        updatedAt: 1788400000,
      },
      error: null,
    })
    const result = await handleAiCatalogHarnessGet(client, config, {
      harness: 'codex-cli',
    })
    expect(textOf(result)).toContain('codex-cli')
  })

  it('ai_catalog.search forwards search params and formats results with effort', async () => {
    const searchSpy = vi
      .spyOn(client.delivery.catalog, 'search')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [
            {
              model: {
                object: 'projects.ai-model',
                id: 'aimod_1',
                key: 'claude-sonnet-5-5',
                name: 'Claude Sonnet 5.5',
                providerKey: 'anthropic',
                iconKey: 'organizations/anthropic',
                aliases: [],
                familyKey: 'claude-sonnet',
                familyName: 'Claude Sonnet',
                developerOrgKey: 'anthropic',
                developerName: 'Anthropic',
                lifecycle: 'active',
                createdAt: 1788400000,
                updatedAt: 1788400000,
              },
              familyPath: [
                { key: 'claude', name: 'Claude' },
                { key: 'claude-sonnet', name: 'Claude Sonnet' },
              ],
              efforts: ['low', 'medium', 'high'],
              matchedOn: 'key',
              usage30d: 12,
              installed: true,
              deprecated: false,
            },
          ],
          has_more: false,
          next_cursor: null,
          effort: 'high',
        },
        error: null,
      })

    const result = await handleAiCatalogSearch(client, config, {
      q: 'sonnet high',
      developer: 'anthropic',
      capabilities: ['tools', 'reasoning'],
      limit: 10,
    })

    expect(searchSpy).toHaveBeenCalledWith('org_test_123', {
      q: 'sonnet high',
      developer: 'anthropic',
      capabilities: ['tools', 'reasoning'],
      limit: 10,
    })
    expect(textOf(result)).toContain('effort: high')
    expect(textOf(result)).toContain('claude-sonnet-5-5')
    expect(result.structuredContent).toMatchObject({
      object: 'list',
      effort: 'high',
    })
  })

  it('ai_catalog_family.list and ai_catalog_family.get call catalog family methods', async () => {
    const listSpy = vi
      .spyOn(client.delivery.catalog, 'families')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [
            {
              key: 'claude-sonnet',
              name: 'Claude Sonnet',
              developerOrgKey: 'anthropic',
              parentKey: 'claude',
              modelCount: 4,
              childCount: 0,
            },
          ],
          has_more: false,
          total_count: 1,
          url: '/ai-catalog/families',
        },
        error: null,
      })
    const getSpy = vi
      .spyOn(client.delivery.catalog, 'family')
      .mockResolvedValueOnce({
        data: {
          object: 'projects.ai-model-family-detail',
          family: {
            key: 'claude-sonnet',
            name: 'Claude Sonnet',
            developerOrgKey: 'anthropic',
            parentKey: 'claude',
            sourceKey: 'models-dev',
            modelCount: 4,
            childCount: 0,
          },
          path: [{ key: 'claude', name: 'Claude' }],
          children: [],
          models: [],
        },
        error: null,
      })

    const listed = await handleAiCatalogFamiliesList(client, config, {
      developer: 'anthropic',
      parent: 'claude',
    })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      developer: 'anthropic',
      parent: 'claude',
    })
    expect(textOf(listed)).toContain('claude-sonnet')

    const got = await handleAiCatalogFamilyGet(client, config, {
      family: 'claude-sonnet',
    })
    expect(getSpy).toHaveBeenCalledWith('org_test_123', 'claude-sonnet')
    expect(textOf(got)).toContain('claude-sonnet')
  })

  it('ai_catalog_developer.list and ai_catalog_developer.get call catalog developer methods', async () => {
    const listSpy = vi
      .spyOn(client.delivery.catalog, 'developers')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [
            {
              key: 'anthropic',
              name: 'Anthropic',
              logoKey: 'organizations/anthropic',
              modelCount: 8,
              familyCount: 4,
            },
          ],
          has_more: false,
          total_count: 1,
          url: '/ai-catalog/developers',
        },
        error: null,
      })
    const getSpy = vi
      .spyOn(client.delivery.catalog, 'developer')
      .mockResolvedValueOnce({
        data: {
          object: 'projects.ai-developer-detail',
          developer: {
            object: 'projects.ai-organization',
            id: 'aiorg_anthropic',
            key: 'anthropic',
            name: 'Anthropic',
            legalName: null,
            type: 'company',
            status: 'active',
            websiteUrl: 'https://www.anthropic.com',
            documentationUrl: null,
            description: null,
            countryCode: 'US',
            logoKey: 'organizations/anthropic',
            sourceKey: 'models-dev',
            verificationStatus: 'verified',
            createdAt: 1788400000,
            updatedAt: 1788400000,
          },
          families: [],
          providers: [],
        },
        error: null,
      })

    const listed = await handleAiCatalogDevelopersList(client, config, {})
    expect(listSpy).toHaveBeenCalledWith('org_test_123')
    expect(textOf(listed)).toContain('anthropic')

    const got = await handleAiCatalogDeveloperGet(client, config, {
      developer: 'anthropic',
    })
    expect(getSpy).toHaveBeenCalledWith('org_test_123', 'anthropic')
    expect(textOf(got)).toContain('anthropic')
  })

  it('execution.create passes runtime and controller through', async () => {
    const createSpy = vi
      .spyOn(client.delivery.executions, 'create')
      .mockResolvedValueOnce({
        data: {
          object: 'projects.execution',
          id: 'agex_1',
          tenantId: 'tnt_123',
          runId: 'imprun_1',
          role: 'implementer',
          harnessKey: 'codex-cli',
          controllerHarnessKey: 't3-code',
        } as Execution,
        error: null,
      })
    await handleExecutionCreate(client, config, {
      run: 'imprun_1',
      role: 'implementer',
      harnessKey: 'codex-cli',
      controllerHarnessKey: 't3-code',
      runtime: {
        controllerHarnessKey: 't3-code',
        options: [{ key: 'reasoning.effort', value: 'high' }],
      },
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'imprun_1', {
      role: 'implementer',
      harnessKey: 'codex-cli',
      controllerHarnessKey: 't3-code',
      runtime: {
        controllerHarnessKey: 't3-code',
        options: [{ key: 'reasoning.effort', value: 'high' }],
      },
    })
  })
})
