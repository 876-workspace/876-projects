import { afterEach, describe, expect, it, vi } from 'vitest'

import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { callOperation } from './test-support/operations.js'

const textOf = (result: { content: unknown }) =>
  (result.content as Array<{ type: string; text?: string }>)
    .map((block) => block.text ?? '')
    .join('\n')

const session = {
  id: 'agex_1',
  rootId: 'agex_root',
  parentId: 'agex_root',
  depth: 1,
  projectId: 'prj_1',
  issueId: 'iss_1',
  issueKey: 'PROJ-1',
  runId: 'run_1',
  goalId: null,
  title: 'Fix the live view',
  stage: 'implementing',
  executionStatus: 'running',
  state: 'working',
  outcome: null,
  endReason: { reason: 'startup_failed', detail: 'heartbeat rejected' },
  summary: null,
  note: null,
  identity: {
    harness: { value: 'codex', source: 'reported' },
    harnessVersion: { value: null, source: null },
    model: { value: 'gpt-5', source: 'reported' },
    reasoningEffort: { value: 'high', source: 'reported' },
    role: 'worker',
  },
  runtime: {
    provider: 'rex',
    authority: 'daemon',
    accessMode: 'trusted',
    runRef: 'block:abc',
    machineId: 'mch_powerhouse',
  },
  taskCounts: { total: 0, done: 0 },
  currentTask: null,
  startedAt: '2026-12-20T10:00:00Z',
  lastActivityAt: null,
  endedAt: '2026-12-20T10:05:00Z',
  report: { id: 'rpt_1', status: 'final', result: 'done', title: 'Fixed', summary: 'All green', submittedAt: '2026-12-20T10:05:00Z' },
  children: [],
}

const planSummary = (id: string, slug: string) => ({
  object: 'projects.plan' as const,
  id,
  projectId: 'prj_1',
  slug,
  title: slug,
  kind: 'exploration' as const,
  status: 'draft' as const,
  summary: null,
  format: 'markdown' as const,
  webUrl: `https://example.test/plans/${id}`,
  updatedAt: 1788400000,
  currentRevision: 1,
})

const brief = (id: string, key: string, title: string) => ({
  kind: 'implementation',
  object: 'projects.brief',
  id,
  tenantId: 'tnt_123',
  runId: 'run_a',
  stepId: 'stp_1',
  key,
  title,
  bodyMarkdown: 'Body.',
  objective: null,
  status: 'dispatched',
  scopePaths: [],
  forbiddenPaths: [],
  recommendedCapability: null,
  position: 0,
  size: null,
  dataLevel: null,
  parentBriefId: null,
  parentSections: [],
  createdAt: 1788400000,
  updatedAt: 1788400000,
})

const fullPlan = (id: string, slug: string, pinnedRuns: { id: string; planRevisionId: null }[] = []) => ({
  ...planSummary(id, slug),
  page: {
    object: 'projects.plan-page' as const,
    id,
    tenantId: 'tnt_123',
    projectId: 'prj_1',
    slug,
    title: slug,
    body: '# Plan',
    contentFormat: 'markdown',
    content: null,
    contentSchemaVersion: null,
    currentRevisionId: 'drv_1',
    parentPageId: null,
    issueId: null,
    runId: null,
    kind: 'plan' as const,
    planStatus: null,
    planSourceRef: null,
    planSummary: null,
    revisionCount: 1,
    authorUserId: 'usr_1',
    authorExecutionId: null,
    createdAt: 1788400000,
    updatedAt: 1788400000,
  },
  associations: [],
  pinnedRuns,
})

describe('reading Executions, Briefs and Plans', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const connected = () => {
    const { client } = createClient()
    const { registry } = buildProjectsMcpServerWithRegistry(config, client)
    return { client, registry }
  }

  it('execution.get shows the state, binding, parent, end reason and report', async () => {
    const { client, registry } = connected()
    const retrieve = vi
      .spyOn(client.agentSessions, 'retrieve')
      .mockResolvedValue({ data: session, error: null } as never)
    const result = await callOperation(registry, 'execution.get', {
      executionId: 'agex_1',
    })
    expect(retrieve).toHaveBeenCalledWith(config.organizationId, 'agex_1')
    const text = textOf(result)
    for (const part of [
      'State: working',
      'Harness: codex, model: gpt-5, effort: high, role: worker',
      'Runtime: rex (daemon) run block:abc on machine mch_powerhouse',
      'Parent: agex_root',
      'End reason: startup_failed (heartbeat rejected)',
      'Report (final): Fixed: All green',
    ])
      expect(text).toContain(part)
    expect(result.structuredContent).toMatchObject({ execution: { id: 'agex_1' } })
  })

  it('plan.get finds a Plan by slug and refuses an unknown one', async () => {
    const { client, registry } = connected()
    vi.spyOn(client.plans, 'list')
      .mockResolvedValueOnce({
        data: { object: 'list', data: [planSummary('plan_1', 'other')], has_more: true, total_count: 2, url: '' },
        error: null,
      } as never)
      .mockResolvedValueOnce({
        data: { object: 'list', data: [planSummary('plan_2', 'fleet-and-live-view-fixes')], has_more: false, total_count: 2, url: '' },
        error: null,
      } as never)
    const retrieve = vi.spyOn(client.plans, 'retrieve').mockResolvedValue({
      data: fullPlan('plan_2', 'fleet-and-live-view-fixes'),
      error: null,
    } as never)
    const found = await callOperation(registry, 'plan.get', {
      projectId: 'prj_1',
      slug: 'fleet-and-live-view-fixes',
    })
    expect(found.isError).toBeFalsy()
    expect(retrieve).toHaveBeenCalledWith(config.organizationId, 'prj_1', 'plan_2')

    vi.spyOn(client.plans, 'list').mockResolvedValue({
      data: { object: 'list', data: [], has_more: false, total_count: 0, url: '' },
      error: null,
    } as never)
    const missing = await callOperation(registry, 'plan.get', {
      projectId: 'prj_1',
      slug: 'nope',
    })
    expect(missing.isError).toBe(true)
    expect(textOf(missing)).toContain('No Plan with slug nope')

    const both = await callOperation(registry, 'plan.get', {
      projectId: 'prj_1',
      slug: 'x',
      planId: 'plan_1',
    })
    expect(both.isError).toBe(true)
  })

  it("brief.list lists a Plan's Briefs by slug and searches them by title", async () => {
    const { client, registry } = connected()
    vi.spyOn(client.plans, 'list').mockResolvedValue({
      data: { object: 'list', data: [planSummary('plan_2', 'fleet')], has_more: false, total_count: 1, url: '' },
      error: null,
    } as never)
    vi.spyOn(client.plans, 'retrieve').mockResolvedValue({
      data: fullPlan('plan_2', 'fleet', [
        { id: 'run_a', planRevisionId: null },
        { id: 'run_b', planRevisionId: null },
      ]),
      error: null,
    } as never)
    const list = vi.spyOn(client.delivery.briefs, 'list').mockImplementation(
      async (_org: string, runId: string) =>
        ({
          data: {
            object: 'list',
            data:
              runId === 'run_a'
                ? [brief('brf_1', 'live-view', 'Live view shows replaced sessions')]
                : [brief('brf_2', 'heartbeat', 'Heartbeat rejects new facts')],
            has_more: false,
            total_count: 1,
            url: '',
          },
          error: null,
        }) as never
    )
    const all = await callOperation(registry, 'brief.list', {
      plan: 'fleet',
      project: 'prj_1',
    })
    expect(all.isError).toBeFalsy()
    expect(list.mock.calls.map((call) => call[1])).toEqual(['run_a', 'run_b'])
    expect(all.structuredContent).toMatchObject({ totalCount: 2 })

    const searched = await callOperation(registry, 'brief.list', {
      plan: 'fleet',
      project: 'prj_1',
      q: 'HEARTBEAT',
    })
    expect(
      (searched.structuredContent as { briefs: { id: string }[] }).briefs.map((item) => item.id)
    ).toEqual(['brf_2'])

    const missingProject = await callOperation(registry, 'brief.list', { plan: 'fleet' })
    expect(missingProject.isError).toBe(true)
  })

  it('delegation.get returns one launch record or a clear not-found', async () => {
    const { client } = createClient()
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent'
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: { executionId: 'agex_parent', runId: 'run_1', issueIds: [] },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      client,
      undefined,
      { getDaemonClient: async () => null }
    )
    const record = {
      taskId: 'agex_child',
      executionId: 'agex_child',
      briefId: 'brief_1',
      runId: 'run_1',
      status: 'running',
      workState: 'working',
      hasPendingQuestion: false,
    }
    vi.spyOn(client.delivery.delegations, 'list')
      .mockResolvedValueOnce({ data: { object: 'list', data: [record], has_more: false, total_count: 1 }, error: null } as never)
      .mockResolvedValueOnce({ data: { object: 'list', data: [], has_more: false, total_count: 0 }, error: null } as never)
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    try {
      const found = await callOperation(registry, 'delegation.get', { taskId: 'agex_child' })
      expect(found.structuredContent).toMatchObject({ delegation: { taskId: 'agex_child' } })
      const missing = await callOperation(registry, 'delegation.get', { taskId: 'agex_other' })
      expect(missing.isError).toBe(true)
      expect(textOf(missing)).toContain('not one of your delegated children')
    } finally {
      delete process.env.PROJECTS_CALLER_EXECUTION_ID
    }
  })
})
