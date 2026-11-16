import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'
import {
  buildProjectsMcpServer,
  buildProjectsOperatorClient,
} from './server.js'
import {
  AGENT_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
  ORCHESTRATOR_INSTRUCTIONS,
  instructionsForProfile,
} from './agent-instructions.js'
import { AGENT_TOOLS } from './tool-profile.js'
import {
  getCurrentSession,
  setCurrentSession,
  getRequestSession,
  withSessionActivity,
  harnessKey,
  adoptPidSession,
  getCurrentPidEntry,
  setCurrentPidEntry,
} from './agent-session-tools.js'
import { registerPid, type ProcessIO } from '@876/projects/agent-lineage'
import { lenientSchema } from './lenient.js'
import { writeState } from '@876/projects/agent-session-state'
import type { Config } from './config.js'

async function setup(
  profile: 'agent' | 'worker' | 'reader' | 'minimal' | undefined = undefined,
  overrides: Partial<Config> = {}
) {
  const { client: operator } = createClient()
  vi.spyOn(operator.delivery.executions.notices, 'list').mockResolvedValue({
    data: { object: 'list', data: [] },
    error: null,
  } as never)
  const session = (id: string) => ({
    id,
    runId: 'imprun_1',
    issueKey: 'PRJ-1',
    issueId: 'iss_1',
    stage: 'implementing',
    state: 'active',
    outcome: null,
  })
  const start = vi.spyOn(operator.agentSessions, 'start').mockImplementation(
    async (_org, input) =>
      ({
        data: {
          session: session(input.parent ? 'child' : 'root'),
          url: 'https://example.test/agents',
          workerBrief:
            '876 tracking — your session: child.\nDo not call session_start.',
        },
        error: null,
      }) as never
  )
  const update = vi
    .spyOn(operator.agentSessions, 'update')
    .mockImplementation(
      async (_org, id) => ({ data: session(id), error: null }) as never
    )
  const end = vi.spyOn(operator.agentSessions, 'end').mockImplementation(
    async (_org, id) =>
      ({
        data: { ...session(id), outcome: 'completed' },
        error: null,
      }) as never
  )
  const list = vi
    .spyOn(operator.agentSessions, 'list')
    .mockResolvedValue({ data: { sessions: [] }, error: null })
  const retrieve = vi
    .spyOn(operator.agentSessions, 'retrieve')
    .mockImplementation(
      async (_org, id) => ({ data: session(id), error: null }) as never
    )
  const requirementReason = {
    current:
      'Docs: 1 pages required at depth standard. Next: docs_check with your changed paths.' as
        string | undefined,
  }
  const runContext = vi
    .spyOn(operator.delivery.runs, 'context')
    .mockImplementation(
      async () =>
        ({
          data: {
            trackingHealth: {
              requirements: [
                {
                  kind: 'documentation',
                  state: requirementReason.current ? 'missing' : 'not-required',
                  ...(requirementReason.current
                    ? { reason: requirementReason.current }
                    : {}),
                },
              ],
            },
          },
          error: null,
        }) as never
    )
  const reportActivity = vi.fn()
  const report = vi
    .spyOn(operator.delivery.executions.reports, 'create')
    .mockImplementation(async () => {
      reportActivity(getRequestSession())
      return {
        data: {
          object: 'projects.execution-report',
          id: 'report_1',
          tenantId: 'tenant',
          executionId: 'child',
          sequence: 1,
          kind: 'implementation',
          status: 'final',
          result: 'completed',
          title: 'Worker results',
          summary: 'Verified',
          bodyMarkdown: 'Implemented and verified',
          sourceRef: 'child:final',
          artifactType: null,
          artifactMetadata: null,
          supersedesReportId: null,
          submittedAt: 1,
          finalizedAt: 1,
          createdAt: 1,
          updatedAt: 1,
        },
        error: null,
      }
    })
  const server = buildProjectsMcpServer(
    { ...config, profile, ...overrides },
    operator
  )
  const [ct, st] = InMemoryTransport.createLinkedPair()
  await server.connect(st)
  const client = new Client({ name: 'Codex CLI', version: '1.2.3' })
  await client.connect(ct)
  return {
    client,
    server,
    start,
    update,
    end,
    list,
    retrieve,
    report,
    reportActivity,
    runContext,
    requirementReason,
    operator,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}
const textOf = (result: Awaited<ReturnType<Client['callTool']>>) =>
  (result.content as { type: string; text?: string }[])
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n')

beforeEach(() => {
  vi.stubEnv('HOME', mkdtempSync(resolve(tmpdir(), 'mcp-session-')))
  setCurrentSession()
  vi.restoreAllMocks()
})
afterEach(() => vi.unstubAllEnvs())
/** The gateway tools sit next to the legacy ones until the cut-over. */
const GATEWAY_TOOLS = new Set([
  'projects_context',
  'projects_read',
  'projects_write',
  'projects_describe',
  'projects_workflow',
  'projects_session',
])

const legacyNames = (list: { tools: { name: string }[] }) =>
  list.tools.map((tool) => tool.name).filter((name) => !GATEWAY_TOOLS.has(name))

describe('agent sessions', () => {
  it('warns orchestrators about unfinished children and forwards acknowledgements', async () => {
    const s = await setup()
    s.update.mockResolvedValue({
      data: {
        id: 'root',
        stage: 'implementing',
        state: 'active',
        outcome: null,
        identity: { role: 'orchestrator' },
        children: [
          {
            id: 'child',
            issueId: 'issue',
            startedAt: '2026-01-01',
            stage: 'blocked',
            report: null,
          },
        ],
      },
      error: null,
    } as never)
    try {
      const updated = await s.client.callTool({
        name: 'session_update',
        arguments: { session: 'root' },
      })
      expect(textOf(updated)).toContain('Warning: unfinished children: child')
      const acknowledgements = [{ childId: 'child', reason: 'Escalated' }]
      await s.client.callTool({
        name: 'session_end',
        arguments: {
          session: 'root',
          outcome: 'completed',
          summary: 'Done',
          acknowledgements,
        },
      })
      expect(s.end).toHaveBeenCalledWith(
        expect.any(String),
        'root',
        expect.objectContaining({ acknowledgements })
      )
    } finally {
      await s.close()
    }
  })
  it('forwards task issue and worker execution links', async () => {
    const s = await setup()
    const update = vi.spyOn(s.operator.agentSessions, 'update')
    const tasks = [
      {
        title: 'Implement API',
        status: 'in_progress',
        issueId: 'issue-child',
        workerExecutionIds: ['worker'],
      },
    ]
    try {
      const result = await s.client.callTool({
        name: 'session_update',
        arguments: { session: 'root', title: 'Coordinate delivery', tasks },
      })
      expect(result.isError).toBeFalsy()
      expect(update).toHaveBeenCalledWith(
        expect.any(String),
        'root',
        expect.objectContaining({ title: 'Coordinate delivery', tasks })
      )
    } finally {
      await s.close()
    }
  })
  it('retains delegated capability enforcement after a reported orchestrator role', async () => {
    const s = await setup(undefined, {
      principal: {
        role: 'worker',
        grant: { executionId: 'root' },
        capabilities: null,
        expiresAt: 9999999999,
      },
    })
    const create = vi.spyOn(s.operator.plans, 'create')
    try {
      const updated = await s.client.callTool({
        name: 'session_update',
        arguments: { session: 'root', role: 'orchestrator' },
      })
      expect(updated.isError).toBeFalsy()
      const denied = await s.client.callTool({
        name: 'plan_create',
        arguments: {
          projectId: 'project',
          input: { title: 'Delivery', body: 'Scope and criteria' },
        },
      })
      expect(denied.isError).toBe(true)
      expect(textOf(denied)).toContain('auth/forbidden-capability')
      expect(create).not.toHaveBeenCalled()
    } finally {
      await s.close()
    }
  })
  it.each(['session_start', 'session_update'] as const)(
    'unlocks planning tools after successful %s with orchestrator role',
    async (name) => {
      const s = await setup()
      try {
        const changed = vi.spyOn(s.server, 'sendToolListChanged')
        expect(legacyNames(await s.client.listTools())).not.toContain(
          'plan_history'
        )
        const result = await s.client.callTool({
          name,
          arguments:
            name === 'session_start'
              ? { title: 'Coordinate delivery', role: 'orchestrator' }
              : { session: 'root', role: 'orchestrator' },
        })
        expect(result.isError).toBeFalsy()
        expect(textOf(result)).toContain(ORCHESTRATOR_INSTRUCTIONS)
        expect(changed).toHaveBeenCalled()
        const names = legacyNames(await s.client.listTools())
        for (const tool of [
          'plan_create',
          'plan_get',
          'plan_update',
          'plan_history',
          'plan_export',
          'plan_supersede',
          'plan_links_update',
          'runs_create',
          'run_steps_create',
          'briefs_create',
          'brief_context',
          'decisions_create',
          'verification_create',
        ])
          expect(names).toContain(tool)
        expect(names).not.toContain('project_create')
        expect(
          (await s.client.readResource({ uri: '876://rules/orchestrator' }))
            .contents[0]
        ).toHaveProperty('text', ORCHESTRATOR_INSTRUCTIONS)
      } finally {
        await s.close()
      }
    }
  )

  it('restores orchestrator tools from the stored role when naming a session', async () => {
    const s = await setup()
    s.update.mockResolvedValue({
      data: { id: 'root', identity: { role: 'orchestrator' } },
      error: null,
    } as never)
    try {
      await s.client.callTool({
        name: 'session_update',
        arguments: { session: 'root' },
      })
      expect(legacyNames(await s.client.listTools())).toContain('runs_list')
    } finally {
      await s.close()
    }
  })

  it('returns execution and run identifiers in session start text', async () => {
    const s = await setup()
    try {
      const result = await s.client.callTool({
        name: 'session_start',
        arguments: { title: 'Work' },
      })
      expect(textOf(result)).toContain('execution: root')
      expect(textOf(result)).toContain('run: imprun_1')
    } finally {
      await s.close()
    }
  })

  it('restores the agent surface when the current session changes role', async () => {
    const s = await setup()
    try {
      await s.client.callTool({
        name: 'session_update',
        arguments: { session: 'root', role: 'orchestrator' },
      })
      await s.client.callTool({
        name: 'session_update',
        arguments: { session: 'root', role: 'implementer' },
      })
      expect(new Set(legacyNames(await s.client.listTools()))).toEqual(
        AGENT_TOOLS
      )
      expect(s.update).toHaveBeenLastCalledWith(config.organizationId, 'root', {
        stage: undefined,
        note: undefined,
        tasks: undefined,
        identity: { role: 'implementer', source: 'reported' },
      })
    } finally {
      await s.close()
    }
  })

  it('does not unlock planning tools when the role update fails', async () => {
    const s = await setup()
    s.update.mockResolvedValueOnce({
      data: null,
      error: { code: 'auth/forbidden-capability', message: 'Denied' },
    } as never)
    try {
      const result = await s.client.callTool({
        name: 'session_update',
        arguments: { session: 'root', role: 'orchestrator' },
      })
      expect(result.isError).toBe(true)
      expect(new Set(legacyNames(await s.client.listTools()))).toEqual(
        AGENT_TOOLS
      )
    } finally {
      await s.close()
    }
  })

  it.each(['worker', 'minimal'] as const)(
    'keeps the explicit %s surface restricted after reporting a role',
    async (profile) => {
      const s = await setup(profile)
      try {
        const before = legacyNames(await s.client.listTools())
        await s.client.callTool({
          name: 'session_update',
          arguments: { session: 'root', role: 'orchestrator' },
        })
        expect(legacyNames(await s.client.listTools())).toEqual(before)
      } finally {
        await s.close()
      }
    }
  )

  it('does not change the root surface when pre-creating an orchestrator child', async () => {
    const s = await setup()
    try {
      await s.client.callTool({
        name: 'session_start',
        arguments: { title: 'Child', parent: 'root', role: 'orchestrator' },
      })
      expect(new Set(legacyNames(await s.client.listTools()))).toEqual(
        AGENT_TOOLS
      )
    } finally {
      await s.close()
    }
  })
  it.each([true, false])(
    'accepts reported model/effort/role with clientInfo present: %s',
    async (observed) => {
      const s = await setup()
      if (!observed)
        vi.spyOn(s.server.server, 'getClientVersion').mockReturnValue(undefined)
      try {
        const result = await s.client.callTool({
          name: 'session_start',
          arguments: {
            title: 'Identity',
            project: 'PRJ',
            harness: 'claude-code',
            model: 'model',
            reasoningEffort: 'max',
            role: 'reviewer',
          },
        })
        expect(result.isError).toBeFalsy()
        expect(s.start).toHaveBeenCalledWith(
          config.organizationId,
          expect.objectContaining({
            identity: {
              harness: observed ? 'codex' : 'claude-code',
              harnessVersion: observed ? '1.2.3' : undefined,
              model: 'model',
              reasoningEffort: 'max',
              role: 'reviewer',
              source: 'reported',
            },
          })
        )
        if (observed)
          expect(s.update).toHaveBeenCalledWith(config.organizationId, 'root', {
            identity: {
              harness: 'codex',
              harnessVersion: '1.2.3',
              source: 'observed',
            },
          })
        else expect(s.update).not.toHaveBeenCalled()
      } finally {
        await s.close()
      }
    }
  )

  it('reuses the hook-created session using native transport identity', async () => {
    vi.stubEnv('CODEX_THREAD_ID', 'native-bound')
    await writeState(process.env.HOME!, 'native-bound', {
      organizationId: config.organizationId,
      harness: 'codex',
      sessionId: 'hook-root',
    })
    const s = await setup()
    try {
      const result = await s.client.callTool({
        name: 'session_start',
        arguments: { title: 'Already started', model: 'reported' },
      })
      expect(result.structuredContent).toHaveProperty('sessionId', 'hook-root')
      expect(s.start).not.toHaveBeenCalled()
      expect(s.retrieve).toHaveBeenCalledWith(
        config.organizationId,
        'hook-root'
      )
      expect(s.update).toHaveBeenCalledWith(
        config.organizationId,
        'hook-root',
        {
          identity: {
            model: 'reported',
            reasoningEffort: undefined,
            role: undefined,
            source: 'reported',
          },
        }
      )
    } finally {
      await s.close()
    }
  })
  it('starts roots, pre-creates children, credits explicit sessions and clears only the current root', async () => {
    const s = await setup()
    try {
      const root = await s.client.callTool({
        name: 'session_start',
        arguments: {
          title: 'Build it',
          project: 'PRJ',
          plan: 'Implement',
          stage: 'PLANNING',
          model: 'gpt',
          reasoning_effort: 'high',
        },
      })
      expect(root.isError).toBeFalsy()
      expect(root.structuredContent).toHaveProperty('sessionId', 'root')
      expect(getCurrentSession()).toBe('root')
      expect(s.start).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({
          projectKey: 'PRJ',
          plan: ['Implement'],
          stage: 'planning',
          identity: expect.objectContaining({
            harness: 'codex',
            harnessVersion: '1.2.3',
            model: 'gpt',
            reasoningEffort: 'high',
            source: 'reported',
          }),
        })
      )
      expect(s.update).toHaveBeenCalledWith(config.organizationId, 'root', {
        identity: expect.objectContaining({
          harness: 'codex',
          harnessVersion: '1.2.3',
          source: 'observed',
        }),
      })
      expect(textOf(root)).toContain(
        'To give another agent work, use delegate or launch it with the Brief id in its prompt.'
      )
      const child = await s.client.callTool({
        name: 'session_start',
        arguments: {
          title: 'Worker',
          parent: 'root',
          role: 'worker',
          harness: 'claude-code',
        },
      })
      expect(getCurrentSession()).toBe('root')
      expect(textOf(child)).toContain(
        '876 tracking — your session: child.\nDo not call session_start.'
      )
      expect(s.start).toHaveBeenLastCalledWith(
        config.organizationId,
        expect.objectContaining({
          parent: { sessionId: 'root' },
          title: 'Worker',
          identity: expect.objectContaining({
            harness: 'claude-code',
            source: 'reported',
          }),
        })
      )
      expect(textOf(child).split('\n').length).toBeLessThanOrEqual(12)
      await s.client.callTool({
        name: 'session_update',
        arguments: {
          session: 'child',
          tasks: { title: 'Implement', status: 'DONE' },
        },
      })
      expect(s.update).toHaveBeenLastCalledWith(
        config.organizationId,
        'child',
        {
          tasks: [{ title: 'Implement', status: 'done' }],
          stage: undefined,
          note: undefined,
        }
      )
      const report = await s.client.callTool({
        name: 'execution_report_submit',
        arguments: {
          execution: 'child',
          bodyMarkdown: 'Implemented and verified',
          status: 'final',
          result: 'completed',
          sourceRef: 'child:final',
        },
      })
      expect(report.isError).toBeFalsy()
      expect(report.structuredContent).toHaveProperty(
        'report.executionId',
        'child'
      )
      expect(s.report).toHaveBeenCalledWith(config.organizationId, 'child', {
        bodyMarkdown: 'Implemented and verified',
        status: 'final',
        result: 'completed',
        sourceRef: 'child:final',
      })
      expect(s.reportActivity).toHaveBeenCalledWith('child')
      await s.client.callTool({
        name: 'session_end',
        arguments: {
          session: 'child',
          outcome: 'COMPLETED',
          summary: 'Done',
          changed_paths: 'src/file.ts',
        },
      })
      expect(s.end).toHaveBeenLastCalledWith(config.organizationId, 'child', {
        outcome: 'completed',
        summary: 'Done',
        changedPaths: ['src/file.ts'],
      })
      expect(getCurrentSession()).toBe('root')
      await s.client.callTool({
        name: 'session_end',
        arguments: { outcome: 'completed', summary: 'Done' },
      })
      expect(getCurrentSession()).toBeUndefined()
    } finally {
      await s.close()
    }
  })
  it('ends session_end with the Documentation requirement line, and with nothing when the module is off', async () => {
    const s = await setup()
    try {
      const open = await s.client.callTool({
        name: 'session_end',
        arguments: { session: 'root', outcome: 'completed', summary: 'Done' },
      })
      expect(s.runContext).toHaveBeenCalledWith(expect.any(String), 'imprun_1')
      expect(textOf(open)).toContain(
        '\nDocs: 1 pages required at depth standard. Next: docs_check with your changed paths.'
      )
      s.requirementReason.current = undefined
      const off = await s.client.callTool({
        name: 'session_end',
        arguments: { session: 'root', outcome: 'completed', summary: 'Done' },
      })
      expect(textOf(off)).not.toContain('Docs:')
    } finally {
      await s.close()
    }
  })
  it('passes endReason and endDetail through session_end', async () => {
    const s = await setup()
    try {
      await s.client.callTool({
        name: 'session_end',
        arguments: {
          session: 'child',
          outcome: 'failed',
          summary: 'Stopped',
          endReason: 'permission-denied',
          endDetail: 'No write access',
        },
      })
      expect(s.end).toHaveBeenLastCalledWith(
        expect.any(String),
        'child',
        expect.objectContaining({
          outcome: 'failed',
          endReason: 'permission-denied',
          endDetail: 'No write access',
        })
      )
      const rejected = await s.client.callTool({
        name: 'session_end',
        arguments: {
          session: 'child',
          outcome: 'cancelled',
          summary: 'x',
          endReason: 'auto-ended',
        },
      })
      expect(rejected.isError).toBe(true)
    } finally {
      await s.close()
    }
  })
  it('returns concise field validation and missing-session errors', async () => {
    const s = await setup()
    try {
      const invalid = await s.client.callTool({
        name: 'session_update',
        arguments: { stage: 'wrong' },
      })
      const message = textOf(invalid)
      expect(message).toContain(
        'stage: accepted values: planning, implementing, verifying, reviewing, blocked, waiting'
      )
      expect(message).not.toContain('\n')
      const missing = await s.client.callTool({
        name: 'session_end',
        arguments: { outcome: 'completed', summary: 'Done' },
      })
      expect(textOf(missing)).toContain('session: supply a session id')
    } finally {
      await s.close()
    }
  })
  it('limits worker lists to the bound session', async () => {
    vi.stubEnv('PROJECTS_CALLER_EXECUTION_ID', 'child')
    const s = await setup('worker')
    try {
      await s.client.callTool({
        name: 'sessions_list',
        arguments: { root: 'other' },
      })
      expect(s.list).toHaveBeenCalledWith(config.organizationId, {
        rootId: 'child',
        projectId: undefined,
        state: undefined,
      })
    } finally {
      vi.unstubAllEnvs()
      await s.close()
    }
  })
  it('returns stage history in the sessions list structured output', async () => {
    const s = await setup()
    const stageHistory = [
      { stage: 'planning', at: '2026-10-24T00:00:00Z' },
      { stage: 'implementing', at: '2026-10-24T00:01:00Z' },
    ]
    s.list.mockResolvedValue({
      data: {
        sessions: [
          {
            id: 'root',
            stage: 'implementing',
            state: 'active',
            title: 'Build',
            stageHistory,
          },
        ],
      },
      error: null,
    } as never)
    try {
      const result = await s.client.callTool({
        name: 'sessions_list',
        arguments: {},
      })
      expect(result.structuredContent).toMatchObject({
        sessions: [{ stageHistory }],
      })
    } finally {
      await s.close()
    }
  })
  it('pages flattened session results with a continuation cursor', async () => {
    const s = await setup()
    s.list.mockResolvedValue({
      data: {
        sessions: Array.from({ length: 30 }, (_, i) => ({
          id: `session-${i}`,
          stage: 'planning',
          state: 'active',
          title: 'Work',
        })),
      },
      error: null,
    } as never)
    try {
      const first = await s.client.callTool({
        name: 'sessions_list',
        arguments: {},
      })
      expect(first.structuredContent).toMatchObject({
        hasMore: true,
        nextStartingAfter: 'session-24',
      })
      const next = await s.client.callTool({
        name: 'sessions_list',
        arguments: { startingAfter: 'session-24' },
      })
      expect(next.structuredContent).toMatchObject({
        sessions: [
          { id: 'session-25' },
          { id: 'session-26' },
          { id: 'session-27' },
          { id: 'session-28' },
          { id: 'session-29' },
        ],
        hasMore: false,
      })
    } finally {
      await s.close()
    }
  })
  it('lets a worker report its assigned session without prompting for a new one', async () => {
    vi.stubEnv('PROJECTS_CALLER_EXECUTION_ID', 'child')
    const s = await setup('worker')
    try {
      const result = await s.client.callTool({
        name: 'execution_report_submit',
        arguments: {
          execution: 'child',
          bodyMarkdown: 'Implemented and verified',
          status: 'final',
          result: 'completed',
        },
      })
      expect(result.isError).toBeFalsy()
      expect(result.structuredContent).toHaveProperty(
        'report.executionId',
        'child'
      )
      expect(textOf(result)).not.toContain('call session_start')
      expect(s.reportActivity).toHaveBeenCalledWith('child')
      expect(s.start).not.toHaveBeenCalled()
      expect(s.end).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
      await s.close()
    }
  })
  it('wires the SDK getter to current and explicit request sessions', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ data: mockIssue, error: null }), {
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = buildProjectsOperatorClient({
      ...config,
      delegationToken: 'test',
    })
    setCurrentSession('root')
    await withSessionActivity('child', async () => {
      expect(getRequestSession()).toBe('child')
      await client.issues.retrieve(config.organizationId, 'PRJ-1')
    })
    expect(
      new Headers(fetch.mock.calls[0][1]?.headers).get('x-876-agent-session')
    ).toBe('child')
    fetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ data: mockIssue, error: null }), {
        headers: { 'content-type': 'application/json' },
      })
    )
    await client.issues.retrieve(config.organizationId, 'PRJ-1')
    expect(
      new Headers(fetch.mock.calls[1][1]?.headers).get('x-876-agent-session')
    ).toBe('root')
  })
  it('accepts nested docs shorthand, numeric strings and snake case without growing schemas', async () => {
    const schema = lenientSchema(
      z.object({
        someCount: z.number(),
        changedPaths: z.array(z.string()),
        units: z.array(
          z.object({
            unitKey: z.string(),
            confidence: z.enum(['observed', 'inferred']),
          })
        ),
      })
    )
    expect(
      await schema['~standard'].validate({
        some_count: '3',
        changed_paths: 'a.ts',
        units: { unit_key: 'module:x', confidence: 'OBSERVED' },
      })
    ).toEqual({
      value: {
        someCount: 3,
        changedPaths: ['a.ts'],
        units: [{ unitKey: 'module:x', confidence: 'observed' }],
      },
    })
  })
  it('maps handshake harnesses and preserves unknown names', () => {
    for (const [name, key] of [
      ['Claude Code', 'claude-code'],
      ['OpenCode', 'opencode'],
      ['Kilo Code', 'kilo-code'],
      ['agy', 'antigravity'],
      ['Antigravity', 'antigravity'],
      ['My Tool', 'my-tool'],
    ])
      expect(harnessKey(name!)).toBe(key)
  })
})

describe('agent surface budgets', () => {
  it('ships 59 tools with compact schemas, safe text and matching resources', async () => {
    const s = await setup()
    try {
      const tools = (await s.client.listTools()).tools.filter(
        (tool) => !GATEWAY_TOOLS.has(tool.name)
      )
      expect(new Set(tools.map((t) => t.name))).toEqual(AGENT_TOOLS)
      expect(tools).toHaveLength(59)
      const chars = tools.reduce(
        (n, t) =>
          n +
          JSON.stringify(t.inputSchema).length +
          (t.description?.length ?? 0),
        0
      )
      // Raised from 45000 for D16 organizing tools (Phase 07), to 84000 for the decision reference tools (Phase 04e), then to 86000 for docs_gaps (Phase 07b of the documentation standard).
      expect(chars).toBeLessThanOrEqual(86000)
      // The server ships the short charter followed by the bundled fallback for the profile.
      expect(s.client.getInstructions()).toBe(instructionsForProfile('agent'))
      const resource = await s.client.readResource({
        uri: '876://rules/worker',
      })
      expect(resource.contents[0]).toHaveProperty('text', WORKER_INSTRUCTIONS)
      // Workers finish their scope instead of stopping after investigation,
      // without overriding the user's own instructions or the brief.
      expect(WORKER_INSTRUCTIONS).toMatch(/Investigation alone is not a result/)
      expect(WORKER_INSTRUCTIONS).toMatch(/"partial" naming the blocker/)
      expect(WORKER_INSTRUCTIONS).toMatch(
        /user's instructions and your Brief win/
      )
      expect(WORKER_INSTRUCTIONS).toContain(
        'Do not commit, push, switch branches, stash or reset'
      )
      for (const [instructions, budget] of [
        // Phase 07 texts (plans/agent-delegation/guidance) add delegation,
        // Brief join and report rules; raised to 340 for the read, write, check
        // documentation paragraph of the core contract (documentation standard).
        // Raised to 440 and 480 for agent-text.md §3 (D01: role defaults are
        // served through projects_context, no longer part of server
        // instructions). Phase 3a removes this budget with the profiles.
        [AGENT_INSTRUCTIONS, 440],
        [WORKER_INSTRUCTIONS, 480],
      ] as const) {
        expect(instructions.split(/\s+/).length).toBeLessThanOrEqual(budget)
        expect(instructions).not.toMatch(
          /mandatory|never skip|fallback|disclose/i
        )
        for (const path of instructions.match(
          /(?:apps|packages|src|\.agents)\/[\w./-]+/g
        ) ?? [])
          expect(
            existsSync(resolve(import.meta.dirname, '../../..', path))
          ).toBe(true)
      }
      expect(
        JSON.stringify(
          tools.map(({ inputSchema, description }) => ({
            inputSchema,
            description,
          }))
        )
      ).not.toMatch(
        /mandatory|never skip|fallback|disclose|repair|reuse matching/i
      )
      console.info(
        `agent budget: tools=${tools.length} schemaChars=${chars} agentWords=${AGENT_INSTRUCTIONS.split(/\s+/).length} workerWords=${WORKER_INSTRUCTIONS.split(/\s+/).length}`
      )
    } finally {
      await s.close()
    }
  })

  it('adopts the execution from a registered pid entry at startup unless PROJECTS_EXECUTION_ID is set', async () => {
    const homeDir = mkdtempSync(`${tmpdir()}/mcp-pid-`)
    const io: ProcessIO = {
      platform: 'linux',
      exec: async () => '',
      readFile: async (path) => {
        if (path === '/proc/77/stat')
          return `77 (codex) S 1 ${Array(17).fill('0').join(' ')} 555`
        if (path === '/proc/77/cmdline') return 'codex\0exec'
        throw new Error('gone')
      },
    }
    await registerPid(homeDir, {
      pid: 77,
      startTime: '555',
      harness: 'codex',
      nativeSessionId: 'native_77',
      nativeRef: 'codex:native_77',
      executionId: 'agex_from_pid',
      cwd: homeDir,
      registeredAt: 1,
    })
    setCurrentSession(undefined)
    setCurrentPidEntry(null)
    await adoptPidSession('codex-cli', {}, homeDir, io, 77)
    expect(getCurrentPidEntry()?.nativeRef).toBe('codex:native_77')
    expect(getCurrentSession()).toBe('agex_from_pid')

    setCurrentSession(undefined)
    await adoptPidSession(
      'codex-cli',
      { PROJECTS_EXECUTION_ID: 'agex_explicit' },
      homeDir,
      io,
      77
    )
    expect(getCurrentSession()).toBeUndefined()
    setCurrentPidEntry(null)
  })

  it('forwards T3 threadRef, t3Thread, and machineId on session_start when present', async () => {
    const homeDir = mkdtempSync(`${tmpdir()}/mcp-t3-`)
    const machineUuid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    mkdirSync(join(homeDir, '.876'), { recursive: true })
    writeFileSync(join(homeDir, '.876', 'machine-id'), `${machineUuid}\n`)
    vi.stubEnv('T3_THREAD_ID', 'thr_mcp_env')
    setCurrentSession(undefined)
    const s = await setup()
    try {
      setCurrentPidEntry(null, homeDir)
      const res = await s.client.callTool({
        name: 'session_start',
        arguments: { title: 'MCP T3 session', project: 'PRJ' },
      })
      expect(res.isError).toBeFalsy()
      expect(s.start).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({
          projectKey: 'PRJ',
          threadRef: 'thr_mcp_env',
          t3Thread: true,
          machineId: machineUuid,
        })
      )
    } finally {
      vi.unstubAllEnvs()
      setCurrentPidEntry(null)
      setCurrentSession(undefined)
      rmSync(homeDir, { recursive: true, force: true })
      await s.close()
    }
  })

  it('formats session_end missing-changeset notices and required warnings (I41)', async () => {
    const noticeMsg =
      'Release note missing: you changed @876/billing (2 files) without a changeset. Add one with `pnpm changeset`, or call change_entry_create. Skip this for tests, docs or refactors with no visible effect.'
    const baseEnded = {
      id: 'root',
      runId: 'imprun_1',
      issueKey: 'PRJ-1',
      issueId: 'iss_1',
      stage: 'implementing',
      state: 'ended',
      outcome: 'completed',
    }
    const s = await setup()
    try {
      s.end.mockResolvedValueOnce({
        data: {
          ...baseEnded,
          releaseNotices: [
            {
              releaseUnitId: 'runit_1',
              unit: '@876/billing',
              fileCount: 2,
              required: false,
              message: noticeMsg,
            },
          ],
        } as never,
        error: null,
      })
      const advisory = await s.client.callTool({
        name: 'session_end',
        arguments: { session: 'root', outcome: 'completed', summary: 'Done' },
      })
      expect((advisory.content[0] as { text: string }).text).toContain(
        noticeMsg
      )
      expect((advisory.content[0] as { text: string }).text).not.toContain(
        'Warning (required):'
      )

      s.end.mockResolvedValueOnce({
        data: {
          ...baseEnded,
          releaseNotices: [
            {
              releaseUnitId: 'runit_1',
              unit: '@876/billing',
              fileCount: 2,
              required: true,
              message: noticeMsg,
            },
          ],
          warnings: [
            {
              code: 'RELEASE_CHANGESET_MISSING',
              required: true,
              unit: '@876/billing',
              fileCount: 2,
              message: noticeMsg,
            },
          ],
        } as never,
        error: null,
      })
      const requiredRes = await s.client.callTool({
        name: 'session_end',
        arguments: { session: 'root', outcome: 'completed', summary: 'Done' },
      })
      expect((requiredRes.content[0] as { text: string }).text).toContain(
        `Warning (required): ${noticeMsg}`
      )
    } finally {
      await s.close()
    }
  })
})
