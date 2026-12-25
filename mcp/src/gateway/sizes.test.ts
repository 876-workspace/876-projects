import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CallToolResult } from '@modelcontextprotocol/server'
import type { GoalDetail, Issue, Run } from '@876/projects/contracts'
import type {
  FleetAccount,
  FleetStatus,
  Machine,
  UsageLimitReading,
} from '@876/projects'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { setCurrentSession } from '../agent-session-tools.js'
import { mockGoal, mockIssue } from '../handlers.test-fixtures.js'
import { ANSWER_LIMITS, answerSize } from './limits.js'
import { connectedGateway } from './test-support.js'
import { resetReportedSessionRole } from './session.js'

const NOW = 1_800_000_000

const orchestrator = {
  principal: {
    role: 'orchestrator' as const,
    grant: {},
    capabilities: null,
    expiresAt: 2_000_000_000,
  },
}

let close: (() => Promise<void>) | undefined
let cleanCwd: string | undefined
beforeEach(() => {
  setCurrentSession(undefined)
  resetReportedSessionRole()
  vi.spyOn(Date, 'now').mockReturnValue(NOW * 1000)
  cleanCwd = mkdtempSync(join(tmpdir(), 'mcp-sizes-cwd-'))
  vi.spyOn(process, 'cwd').mockReturnValue(cleanCwd)
})
afterEach(async () => {
  await close?.()
  close = undefined
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  if (cleanCwd) {
    rmSync(cleanCwd, { recursive: true, force: true })
    cleanCwd = undefined
  }
})

const ok = (
  text: string,
  structuredContent?: Record<string, unknown>
): CallToolResult => ({
  content: [{ type: 'text', text }],
  ...(structuredContent ? { structuredContent } : {}),
})

const window = (
  harnessKey: string,
  accountRef: string,
  windowKind: 'five_hour' | 'weekly',
  usedPercent: number
): UsageLimitReading => ({
  harnessKey,
  accountRef,
  bucket: harnessKey,
  windowKind,
  windowMinutes: windowKind === 'weekly' ? 10_080 : 300,
  scope: 'account',
  rawId: null,
  scopeModel: null,
  unit: 'percent',
  used: usedPercent,
  limit: 100,
  usedPercent,
  state: 'available',
  provenance: 'reported',
  confidence: 'high',
  resetsAt: NOW + (windowKind === 'weekly' ? 259_200 : 7_200),
  resetsIn: windowKind === 'weekly' ? 259_200 : 7_200,
  observedAt: NOW,
  observedOnMachineId: 'mach_1',
})

const account = (index: number): FleetAccount => {
  const harnessKey = ['claude', 'codex', 'agy'][index % 3]!
  const accountRef = `${harnessKey}-${Math.floor(index / 3) + 1}`
  const fiveHour = window(harnessKey, accountRef, 'five_hour', 20 + index * 5)
  const weekly = window(harnessKey, accountRef, 'weekly', 10 + index * 3)
  return {
    accountRef,
    label: `${harnessKey} ${Math.floor(index / 3) + 1}`,
    providerKey: harnessKey,
    kind: 'subscription',
    planLabel: index % 2 === 0 ? 'pro' : 'free',
    status: 'active',
    machines: ['mach_1', 'mach_2'],
    tightestWindow: weekly,
    suspendedModels: [],
    stale: false,
    nextAvailableAt: null,
    windows: [fiveHour, weekly],
  }
}

const liveAgent = (index: number): Machine['agents'][number] => ({
  provenance: 'reported',
  harness: 'claude',
  accountRef: 'claude-1',
  accountLabel: 'claude 1',
  model: 'claude-sonnet-5',
  runId: `imprun_${index + 1}`,
  executionId: `agex_live_${index + 1}`,
  pid: 10_000 + index,
  state: 'running',
  linked: true,
  protected: false,
  startedAt: NOW - 600,
  cwd: '/repo',
  title: `Live session ${index + 1}`,
  lastSeenAt: NOW - 10,
})

const machine = (
  id: string,
  label: string,
  liveSessions: number,
  freeGb: number
): Machine => ({
  object: 'machine',
  id,
  label,
  role: 'interactive',
  online: true,
  draining: false,
  sampledAt: NOW,
  lastHeartbeatAt: NOW,
  snapshot: {
    sampledAt: NOW,
    cpuUtilization: 0.1,
    freeMemoryBytes: freeGb * 1024 ** 3,
    availableMemoryBytes: freeGb * 1024 ** 3,
    totalMemoryBytes: 8 * 1024 ** 3,
    loadAverage: [0, 0, 0],
    swapTotalBytes: 0,
    swapFreeBytes: 0,
    cpuPressure: 1,
    memoryPressure: 1,
    diskTotalBytes: null,
    diskFreeBytes: null,
    processIds: [],
    queuedCount: 0,
  },
  learnedLimits: [],
  agents: Array.from({ length: liveSessions }, (_, index) => liveAgent(index)),
  stopCandidates: [],
  cleanup: null,
})

const fleet = (): FleetStatus => ({
  object: 'fleet',
  machines: [
    machine('mach_1', 'build-1', 3, 5.2),
    machine('mach_2', 'build-2', 2, 3.4),
  ],
  protectedRules: ['sshd'],
  suspendedRoutes: [],
  accounts: Array.from({ length: 12 }, (_, index) => account(index)),
})

function stubFleet(g: Awaited<ReturnType<typeof connectedGateway>>) {
  const data = fleet()
  vi.spyOn(g.operator.delivery.fleet, 'retrieve').mockResolvedValue({
    data,
    error: null,
  } as never)
  vi.spyOn(g.operator.agentSessions, 'claims').mockResolvedValue({
    data: { claims: [] },
    error: null,
  } as never)
  vi.spyOn(g.operator.delivery.machines, 'executionBoard').mockResolvedValue({
    data: { machines: [] },
    error: null,
  } as never)
  return data
}

const notFound = () =>
  Response.json(
    {
      data: null,
      error: { code: 'projects/not-found', message: 'Not found' },
    },
    { status: 404 }
  )

function stub(
  g: Awaited<ReturnType<typeof connectedGateway>>,
  name: string,
  result: CallToolResult
) {
  const op = g.registry.byRegisteredName(name)!
  return vi.spyOn(op, 'handler').mockResolvedValue(result)
}

const print = (
  name: string,
  size: { text: number; data: number },
  limit: number
) => {
  process.stdout.write(`${name}  ${size.text}  ${size.data}  ${limit}\n`)
}

const expectSizes = (
  name: string,
  size: { text: number; data: number },
  limit: number
) => {
  expect(size.text, `${name} text`).toBeLessThanOrEqual(limit)
  expect(size.data, `${name} data`).toBeLessThanOrEqual(limit)
}

const expectWithinLimit = (
  name: string,
  result: CallToolResult,
  limit: number
) => {
  const size = answerSize(result)
  print(name, size, limit)
  expectSizes(name, size, limit)
}

async function gateway(
  overrides: Parameters<typeof connectedGateway>[0] = orchestrator
) {
  const g = await connectedGateway(overrides)
  close = g.close
  g.fetchMock.mockImplementation(async () => notFound())
  return g
}

describe('answer sizes', () => {
  // Repaired in phase 3 by the shorter context answer.
  it.fails('projects_context as orchestrator', async () => {
    const g = await gateway()
    stubFleet(g)
    stub(
      g,
      'context.guidance',
      ok(
        'Project settings: stopped doc kinds: none · plans in repo: during work.'
      )
    )
    stub(g, 'guidance.get', ok('Orchestrator defaults.'))
    const result = await g.client.callTool({
      name: 'projects_context',
      arguments: {},
    })
    expectWithinLimit('context', result, ANSWER_LIMITS.context)
  })

  // Repaired in phase 3 by the shorter context answer.
  it.fails(
    'projects_context with the fleet revision of the first answer',
    async () => {
      const g = await gateway()
      stubFleet(g)
      stub(
        g,
        'context.guidance',
        ok(
          'Project settings: stopped doc kinds: none · plans in repo: during work.'
        )
      )
      stub(g, 'guidance.get', ok('Orchestrator defaults.'))
      const first = await g.client.callTool({
        name: 'projects_context',
        arguments: {},
      })
      const revision = (
        first.structuredContent as { fleet: { data: { revision: string } } }
      ).fleet.data.revision
      const result = await g.client.callTool({
        name: 'projects_context',
        arguments: { fleet: revision },
      })
      expectWithinLimit(
        'context unchanged fleet',
        result,
        ANSWER_LIMITS.contextUnchangedFleet
      )
    }
  )

  // Repaired in phase 3 by the shorter session end.
  it.fails('projects_session start, update and end', async () => {
    const g = await gateway()
    stubFleet(g)
    const session = {
      id: 'agex_session_1',
      title: 'Size check',
      stage: 'implementing',
      state: 'active',
      outcome: null,
      runId: 'imprun_1',
      unplanned: false,
      issueKey: 'PROJ-1',
      identity: { role: 'orchestrator' },
    }
    vi.spyOn(g.operator.agentSessions, 'start').mockResolvedValue({
      data: { session, url: 'https://876.example/agents/agex_session_1' },
      error: null,
    } as never)
    vi.spyOn(g.operator.agentSessions, 'update').mockResolvedValue({
      data: session,
      error: null,
    } as never)
    vi.spyOn(g.operator.agentSessions, 'end').mockResolvedValue({
      data: { ...session, state: 'ended', outcome: 'completed' },
      error: null,
    } as never)
    vi.spyOn(g.operator.delivery.runs, 'context').mockResolvedValue({
      data: { trackingHealth: { requirements: [] } },
      error: null,
    } as never)

    const start = await g.client.callTool({
      name: 'projects_session',
      arguments: { action: 'start', title: 'Size check', project: 'PROJ' },
    })

    const update = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        stage: 'verifying',
        note: 'Running checks',
      },
    })

    const end = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'end',
        outcome: 'completed',
        summary: 'Done',
        changedPaths: ['mcp/src/gateway/limits.ts'],
      },
    })
    const results = [start, update, end]
    const sizes = results.map(answerSize)
    print(
      'session',
      {
        text: Math.max(...sizes.map(({ text }) => text)),
        data: Math.max(...sizes.map(({ data }) => data)),
      },
      ANSWER_LIMITS.session
    )
    for (const [index, action] of ['start', 'update', 'end'].entries()) {
      expectSizes(`session ${action}`, sizes[index]!, ANSWER_LIMITS.session)
    }
  })

  // Repaired in phase 5 by the shorter record read.
  it.fails('reads a Goal with 21 Issues', async () => {
    const g = await gateway()
    const issues: Issue[] = Array.from({ length: 21 }, (_, index) => ({
      ...mockIssue,
      id: `iss_${index + 1}`,
      identifier: `PROJ-${index + 1}`,
      number: index + 1,
      title: `Issue ${index + 1}`,
      description: 'd'.repeat(800),
    }))
    const goal: GoalDetail = {
      ...mockGoal,
      id: 'ms_product',
      key: 'product-modules',
      name: 'Product modules',
    }
    vi.spyOn(g.operator.goals, 'retrieve').mockResolvedValue({
      data: goal,
      error: null,
    } as never)
    vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: issues,
        has_more: false,
        total_count: issues.length,
        url: '/issues',
      },
      error: null,
    } as never)
    vi.spyOn(g.operator.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    } as never)
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'goal', refs: ['product-modules'] },
    })
    expectWithinLimit('goal', result, ANSWER_LIMITS.recordSummary)
  })

  it('reads a Run with 117 attempts', async () => {
    const g = await gateway()
    const attempts = Array.from({ length: 117 }, (_, index) => ({
      issueId: 'iss_123',
      executionId: `agex_${String(index + 1).padStart(26, '0')}`,
      number: index + 1,
      outcome: 'completed' as const,
      briefId: `impbrf_${String(index + 1).padStart(26, '0')}`,
      briefRevision: 1,
    }))
    const run: Run = {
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
      startedAt: NOW - 1000,
      completedAt: null,
      createdByUserId: null,
      sourceRef: null,
      planId: null,
      planRevisionId: null,
      harnessSessionId: null,
      executionPattern: null,
      baseRevision: null,
      result: null,
      completionSummary: null,
      docsStatus: null,
      trackingPolicySnapshot: null,
      createdAt: NOW - 1000,
      updatedAt: NOW,
      attempts,
    }
    vi.spyOn(g.operator.delivery.runs, 'retrieve').mockResolvedValue({
      data: run,
      error: null,
    } as never)
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'run', refs: ['imprun_1'] },
    })
    expectWithinLimit('run', result, ANSWER_LIMITS.recordSummary)
  })

  it('lists 10 Issues', async () => {
    const g = await gateway()
    const issues: Issue[] = Array.from({ length: 10 }, (_, index) => ({
      ...mockIssue,
      id: `iss_${index + 1}`,
      identifier: `PROJ-${index + 1}`,
      number: index + 1,
      title: `Issue ${index + 1}`,
      description: 'd'.repeat(800),
    }))
    vi.spyOn(g.operator.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: issues,
        has_more: false,
        total_count: issues.length,
        url: '/issues',
      },
      error: null,
    } as never)
    const result = await g.client.callTool({
      name: 'projects_read',
      arguments: { resource: 'issue', action: 'list', limit: 10 },
    })
    expectWithinLimit('issue list 10', result, ANSWER_LIMITS.listOfTen)
  })

  // Repaired in phase 5 by the shorter describe answer.
  it.fails('projects_describe with all operations', async () => {
    const g = await gateway()
    const result = await g.client.callTool({
      name: 'projects_describe',
      arguments: {},
    })
    expectWithinLimit('describe', result, ANSWER_LIMITS.describeAll)
  })

  // Repaired in phase 6 by the shorter error answer.
  it.fails(
    'answers an unknown filter name on issue list with an error',
    async () => {
      const g = await gateway()
      const result = await g.client.callTool({
        name: 'projects_read',
        arguments: {
          resource: 'issue',
          action: 'list',
          filter: { colour: 'red' },
        },
      })
      expectWithinLimit('error', result, ANSWER_LIMITS.error)
    }
  )
})
