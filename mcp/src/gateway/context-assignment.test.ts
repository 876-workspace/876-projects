import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  STANDING_SESSION_ACTOR_ID,
  type Execution,
  type FleetStatus,
  type Run,
} from '@876/projects/contracts'

import { setCurrentSession } from '../agent-session-tools.js'
import { mockIssue } from '../handlers.test-fixtures.js'
import { connectedGateway, textOf, allText } from './test-support.js'

const orchestrator = {
  principal: {
    role: 'orchestrator' as const,
    grant: {},
    capabilities: null,
    expiresAt: 2_000_000_000,
  },
}

const run: Run = {
  object: 'projects.run',
  id: 'imprun_1',
  tenantId: 'tnt_123',
  issueId: 'iss_123',
  projectId: 'prj_console',
  number: 1,
  title: 'Shared sessions',
  status: 'implementing',
  strategy: 'direct',
  baseBranch: null,
  workingBranch: null,
  targets: [],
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

const execution: Execution = {
  object: 'projects.execution',
  id: 'agex_1',
  tenantId: 'tnt_123',
  runId: 'imprun_1',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
  delegationDepth: 0,
  harnessSessionId: null,
  sourceRef: null,
  modelProviderKey: null,
  gatewayProviderKey: null,
  role: 'orchestrator',
  harnessKey: 'claude-code',
  harnessVersion: null,
  routeKey: null,
  modelKey: null,
  rawModelIdentifier: null,
  reasoningEffort: null,
  rawReasoningEffort: null,
  modelName: null,
  harnessName: null,
  modelIconKey: null,
  harnessIconKey: null,
  attributionResolution: 'unknown',
  status: 'running',
  startedAt: 1788400000,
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
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

let close: (() => Promise<void>) | undefined
let cleanCwd: string | undefined
beforeEach(() => {
  setCurrentSession(undefined)
  cleanCwd = mkdtempSync(join(tmpdir(), 'mcp-ctx-assignment-'))
  vi.spyOn(process, 'cwd').mockReturnValue(cleanCwd)
  for (const name of [
    'PROJECTS_BRIEF_ID',
    'PROJECTS_PROJECT_ID',
    'PROJECTS_EXECUTION_ID',
    'PROJECTS_CALLER_EXECUTION_ID',
  ])
    vi.stubEnv(name, '')
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  setCurrentSession(undefined)
  await close?.()
  close = undefined
  if (cleanCwd) rmSync(cleanCwd, { recursive: true, force: true })
  cleanCwd = undefined
})

type Gateway = Awaited<ReturnType<typeof connectedGateway>>

function bindSession(g: Gateway, options: { unplanned: boolean }) {
  setCurrentSession('agex_1')
  vi.spyOn(g.operator.delivery.executions, 'retrieve').mockResolvedValue({
    data: execution,
    error: null,
  })
  vi.spyOn(g.operator.delivery.runs, 'retrieve').mockResolvedValue({
    data: run,
    error: null,
  })
  vi.spyOn(g.operator.issues, 'retrieve').mockResolvedValue({
    data: options.unplanned
      ? { ...mockIssue, creatorActorId: STANDING_SESSION_ACTOR_ID }
      : mockIssue,
    error: null,
  })
}

const ok = (
  text: string,
  structuredContent?: Record<string, unknown>
): CallToolResult => ({
  content: [{ type: 'text', text }],
  ...(structuredContent ? { structuredContent } : {}),
})

function stub(g: Gateway, name: string, result: CallToolResult) {
  const op = g.registry.byRegisteredName(name)!
  return vi.spyOn(op, 'handler').mockImplementation(async () => result)
}

const lines = (label: string, count: number) =>
  Array.from({ length: count }, (_, i) =>
    `${label} line ${i} `.padEnd(60, '.')
  ).join('\n')

describe('projects_context assignment', () => {
  it('shows a session with no Issue instead of refusing its own reply', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    bindSession(g, { unplanned: true })

    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { include: ['assignment'] },
    })

    const text = textOf(result)
    expect(text).not.toContain('Unavailable')
    expect(text).toContain('No Issue yet')
    expect(text).toContain('projects_session start')
    expect(text).toContain('Run 1: Shared sessions')
    expect(text).toContain('agex_1')
    expect(result.structuredContent).toMatchObject({
      assignment: { data: { context: { run: { id: 'imprun_1' } } } },
    })
  })

  it('returns the unplanned marker and Project through context.execution', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    bindSession(g, { unplanned: true })

    const result = await g.registry.dispatch(
      'context.execution',
      {},
      {} as never
    )

    expect(result.isError).not.toBe(true)
    expect(result.structuredContent).toMatchObject({
      context: { issue: null, unplanned: true, projectId: 'prj_console' },
    })
  })

  it('keeps the assignment of a session that has an Issue', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    bindSession(g, { unplanned: false })

    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { include: ['assignment'] },
    })

    const text = textOf(result)
    expect(text).toContain('CONSOLE-12 · Fix workspace detail 404s')
    expect(text).toContain('Run 1: Shared sessions')
    expect(text).not.toContain('No Issue yet')
    expect(text).not.toContain('Unavailable')
  })
})

const account: NonNullable<FleetStatus['accounts']>[number] = {
  accountRef: 'claude2',
  label: 'Claude Work',
  providerKey: 'anthropic',
  kind: 'subscription',
  status: 'active',
  machines: [],
  tightestWindow: null,
  suspendedModels: [],
  stale: true,
  nextAvailableAt: null,
  windows: [
    {
      harnessKey: 'claude',
      accountRef: 'claude2',
      bucket: 'claude',
      windowKind: 'weekly',
      windowMinutes: 10080,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'percent',
      used: 95,
      limit: 100,
      usedPercent: 95,
      state: 'available',
      provenance: 'reported',
      confidence: 'high',
      resetsAt: null,
      resetsIn: null,
      observedAt: 1788400000,
      observedOnMachineId: null,
    },
  ],
}

function stubFleet(g: Gateway) {
  const accounts = Array.from({ length: 12 }, (_, i) => ({
    ...account,
    accountRef: `claude${i}`,
    label: `Claude Work ${i}`,
    windows: account.windows.map((window) => ({
      ...window,
      accountRef: `claude${i}`,
    })),
  }))
  vi.spyOn(g.operator.delivery.fleet, 'retrieve').mockResolvedValue({
    data: {
      object: 'fleet',
      machines: [],
      protectedRules: [],
      suspendedRoutes: [],
      accounts,
    },
    error: null,
  })
  vi.spyOn(g.operator.agentSessions, 'claims').mockResolvedValue({
    data: { claims: [] },
    error: null,
  } as never)
  vi.spyOn(g.operator.delivery.machines, 'executionBoard').mockResolvedValue({
    data: { machines: [] },
    error: null,
  } as never)
}

/** Every section large, with large structured data beside the text. */
function stubSections(g: Gateway) {
  const bulk = Array.from({ length: 60 }, (_, i) => ({
    id: `rec_${i}`,
    title: `A record with a reasonably long title, number ${i}`,
    status: 'in-progress',
  }))
  stub(
    g,
    'context.assignment',
    ok(lines('assignment', 100), {
      briefContext: {
        issue: { projectId: 'prj_1' },
        run: { id: 'run_1', planId: null },
        brief: { phaseId: null },
        decisions: bulk,
      },
      executionId: 'agex_worker',
    })
  )
  stub(g, 'context.project', ok(lines('project', 100), { records: bulk }))
  stub(g, 'context.run', ok(lines('run', 100), { records: bulk }))
  stub(g, 'context.guidance', ok(lines('card', 100), { records: bulk }))
  stub(g, 'guidance.get', ok(lines('defaults', 100)))
}

describe('projects_context size and sections', () => {
  it('returns only the named sections, with no fleet or quota data', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    stubSections(g)
    stubFleet(g)

    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1', include: ['run', 'guidance'] },
    })

    expect(Object.keys(result.structuredContent as object)).toEqual([
      'run',
      'guidance',
    ])
    expect(allText(result)).not.toMatch(
      /## Fleet|## Quota|Fleet context|Claude Work/
    )
  })

  it('returns only the digest, not the full snapshot, when a fleet revision is passed', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    stubSections(g)
    stubFleet(g)

    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1', include: ['run'], fleet: 'none' },
    })

    expect(Object.keys(result.structuredContent as object)).toEqual([
      'run',
      'fleet',
    ])
    expect(allText(result)).not.toContain('Fleet context')
  })

  it('gives fleet data once and keeps text and structured content within the limit', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    stubSections(g)
    stubFleet(g)

    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: { brief: 'brf_1' },
    })

    const structured = result.structuredContent as Record<
      string,
      { text: string; data: Record<string, unknown> | null }
    >
    expect(structured).not.toHaveProperty('fleetContext')
    expect(allText(result)).not.toContain('Fleet context')
    // The data beside each text is a summary, never a second copy of it.
    expect(structured.quota!.data).not.toHaveProperty('accounts')
    expect(structured.fleet!.data).not.toHaveProperty('lines')
    expect(allText(result).length).toBeLessThanOrEqual(8000)
    expect(JSON.stringify(structured).length).toBeLessThanOrEqual(8000)
    // The attempt id survives when other data is left out to fit.
    expect(structured.assignment!.data).toMatchObject({
      executionId: 'agex_worker',
    })
  })

  it('trims further when escaping alone takes the structured reply over', async () => {
    const g = await connectedGateway(orchestrator)
    close = g.close
    const quoted = `${'"'.repeat(59)}\n`.repeat(100)
    for (const name of [
      'context.assignment',
      'context.project',
      'context.run',
      'context.guidance',
    ])
      stub(g, name, ok(quoted))
    stub(g, 'guidance.get', ok(quoted))

    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: {
        brief: 'brf_1',
        include: ['assignment', 'project', 'run', 'guidance'],
      },
    })

    expect(JSON.stringify(result.structuredContent).length).toBeLessThanOrEqual(
      8000
    )
  })
})
