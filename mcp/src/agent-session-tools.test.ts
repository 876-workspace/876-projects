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
  buildProjectsMcpServerWithRegistry,
  buildProjectsOperatorClient,
} from './server.js'
import {
  AGENT_INSTRUCTIONS,
  WORKER_INSTRUCTIONS,
} from './agent-instructions.js'
import { callOperation } from './test-support/operations.js'
import { harnessCatalogKey } from '@876/projects/ai-catalog/seed'
import {
  getCurrentSession,
  setCurrentSession,
  getRequestSession,
  withSessionActivity,
  adoptPidSession,
  getCurrentPidEntry,
  setCurrentPidEntry,
  lastSessionActivity,
  noteSessionActivity,
  markSessionEnded,
  MCP_ACTIVITY_INTERVAL_MS,
} from './agent-session-tools.js'
import { registerPid, type ProcessIO } from '@876/projects/agent-lineage'
import { lenientSchema } from './lenient.js'
import { defaultProcessIO } from './client-identity.js'
import { readState, writeState } from '@876/projects/agent-session-state'
import { requestClientInfo, withWorkSession } from './work-session.js'
import type { Config } from './config.js'

/** A delegated worker bound to one session. */
const workerPrincipal = (executionId = 'child'): Partial<Config> => ({
  principal: {
    role: 'worker',
    grant: { executionId },
    capabilities: null,
    expiresAt: 9999999999,
  },
})

async function setup(overrides: Partial<Config> = {}) {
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
            '876 tracking — your session: child.\nDo not call session.start.',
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
      'Docs: 1 pages required at depth standard. Next: docs.check with your changed paths.' as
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
  const { server, registry } = buildProjectsMcpServerWithRegistry(
    { ...config, ...overrides },
    operator
  )
  const [ct, st] = InMemoryTransport.createLinkedPair()
  await server.connect(st)
  const client = new Client({ name: 'Codex CLI', version: '1.2.3' })
  await client.connect(ct)
  return {
    client,
    server,
    registry,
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

let sessionTestHome: string
beforeEach(() => {
  sessionTestHome = mkdtempSync(resolve(tmpdir(), 'mcp-session-'))
  vi.stubEnv('HOME', sessionTestHome)
  for (const name of [
    'PROJECTS_EXECUTION_ID',
    'PROJECTS_CALLER_EXECUTION_ID',
    'PROJECTS_BRIEF_ID',
    'PROJECTS_PROJECT_ID',
    'PROJECTS_PROJECT_KEY',
    'PROJECTS_MODEL',
    'CLAUDECODE',
    'CLAUDE_PID',
    'CLAUDE_EFFORT',
    'CLAUDE_MODEL',
    'CLAUDE_SESSION_ID',
    'CLAUDE_CODE_SESSION_ID',
    'CLAUDE_CODE_ENTRYPOINT',
    'CLAUDE_CODE_EXECPATH',
    'CLAUDE_CODE_MODEL',
    'CLAUDE_CODE_EFFORT',
    'CLAUDE_CONFIG_DIR',
    'CODEX_THREAD_ID',
    'CODEX_SESSION_ID',
    'CODEX_MODEL',
    'CODEX_REASONING_EFFORT',
    'CODEX_HOME',
    'ANTHROPIC_MODEL',
    'OPENAI_MODEL',
    'MUSE_SESSION_ID',
    'OPENCODE',
    'OPENCODE_SESSION_ID',
    'CURSOR_TRACE_ID',
    'GEMINI_SESSION_ID',
  ]) {
    vi.stubEnv(name, '')
  }
  setCurrentSession()
  vi.restoreAllMocks()
  // Keep identity discovery hermetic: never read the real host's process tree.
  const realRead = defaultProcessIO.readFile
  vi.spyOn(defaultProcessIO, 'readFile').mockImplementation((path) =>
    path.startsWith('/proc/')
      ? Promise.reject(new Error('no /proc in tests'))
      : realRead(path)
  )
  vi.spyOn(defaultProcessIO, 'exec').mockRejectedValue(new Error('no ps'))
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(sessionTestHome, { recursive: true, force: true })
})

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
      setCurrentSession('root')
      const updated = await callOperation(s.registry, 'session.update', {
        session: 'root',
      })
      expect(textOf(updated)).toContain('Warning: unfinished children: child')
      const acknowledgements = [{ childId: 'child', reason: 'Escalated' }]
      await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
        acknowledgements,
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
  it('names unfinished workers and suggests acknowledgements when session.end is refused', async () => {
    const s = await setup()
    s.end.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'agent-sessions/unfinished-children',
        message: 'Unfinished child executions require acknowledgement.',
        param: 'acknowledgements',
        details: {
          children: [
            {
              id: 'agex_worker_one',
              issueId: 'iss_1',
              outcome: 'failed',
              report: { title: 'Login fix results' },
            },
            {
              id: 'agex_worker_two',
              issueId: 'iss_2',
              outcome: null,
              report: null,
            },
          ],
        },
      },
    } as never)
    try {
      setCurrentSession('root')
      const result = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
      })
      expect(result.isError).toBe(true)
      const text = textOf(result)
      expect(text).toContain(
        'Error [agent-sessions/unfinished-children]: Unfinished child executions require acknowledgement.'
      )
      expect(text).toContain('agex_worker_one failed Login fix results')
      expect(text).toContain('agex_worker_two still open no report')
      expect(text).toContain('Send the end again with acknowledgements')
      expect(text).toContain(
        '{"acknowledgements":[{"childId":"agex_worker_one","reason":"reviewed"},{"childId":"agex_worker_two","reason":"reviewed"}]}'
      )
      expect(result.structuredContent).toMatchObject({
        error: { code: 'agent-sessions/unfinished-children' },
        suggestedAcknowledgements: [
          { childId: 'agex_worker_one', reason: 'reviewed' },
          { childId: 'agex_worker_two', reason: 'reviewed' },
        ],
      })
    } finally {
      await s.close()
    }
  })
  it('lists at most 20 unfinished workers and suggests acknowledgements for all of them', async () => {
    const s = await setup()
    const children = Array.from({ length: 25 }, (_, index) => ({
      id: `agex_worker_${String(index + 1).padStart(2, '0')}`,
      issueId: `iss_${index + 1}`,
      outcome: 'completed',
      report: { title: `Worker ${index + 1} report` },
    }))
    s.end.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'agent-sessions/unfinished-children',
        message: 'Unfinished child executions require acknowledgement.',
        param: 'acknowledgements',
        details: { children },
      },
    } as never)
    try {
      setCurrentSession('root')
      const result = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
      })
      expect(result.isError).toBe(true)
      const text = textOf(result)
      const [workerSection] = text.split(
        'Send the end again with acknowledgements'
      )
      const workerLines = workerSection!
        .split('\n')
        .filter((line) => line.startsWith('agex_worker_'))
      expect(workerLines).toHaveLength(20)
      expect(workerLines[19]).toBe('agex_worker_20 completed Worker 20 report')
      expect(workerSection).not.toContain('agex_worker_21')
      expect(workerSection!.trimEnd().endsWith('and 5 more')).toBe(true)
      expect(result.structuredContent).toMatchObject({
        suggestedAcknowledgements: children.map((child) => ({
          childId: child.id,
          reason: 'reviewed',
        })),
      })
    } finally {
      await s.close()
    }
  })
  it('answers another session.end refusal as before', async () => {
    const s = await setup()
    const error = {
      code: 'agent-sessions/runtime-owned',
      message:
        'A runtime still owns this execution. Cancel it through its daemon.',
      param: 'sessionId',
      details: { runtime: 'daemon' },
    }
    s.end.mockResolvedValueOnce({ data: null, error } as never)
    try {
      setCurrentSession('root')
      const result = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
      })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(
        'Error [agent-sessions/runtime-owned]: A runtime still owns this execution. Cancel it through its daemon.\nField: sessionId'
      )
      expect(textOf(result)).not.toContain(
        'Send the end again with acknowledgements'
      )
      expect(result.structuredContent).toEqual({ error })
    } finally {
      await s.close()
    }
  })
  it('answers as before when unfinished children details have another shape', async () => {
    const s = await setup()
    s.end.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'agent-sessions/unfinished-children',
        message: 'Unfinished child executions require acknowledgement.',
        param: 'acknowledgements',
        details: { children: 'not a list' },
      },
    } as never)
    try {
      setCurrentSession('root')
      const result = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
      })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain(
        'Error [agent-sessions/unfinished-children]: Unfinished child executions require acknowledgement.'
      )
      expect(textOf(result)).not.toContain(
        'Send the end again with acknowledgements'
      )
      expect(result.structuredContent).not.toHaveProperty(
        'suggestedAcknowledgements'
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
      setCurrentSession('root')
      const result = await callOperation(s.registry, 'session.update', {
        session: 'root',
        title: 'Coordinate delivery',
        tasks,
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
    const s = await setup({
      principal: {
        role: 'worker',
        grant: { executionId: 'root' },
        capabilities: null,
        expiresAt: 9999999999,
      },
    })
    const create = vi.spyOn(s.operator.plans, 'create')
    try {
      const updated = await callOperation(s.registry, 'session.update', {
        session: 'root',
        role: 'orchestrator',
      })
      expect(updated.isError).toBeFalsy()
      const denied = await callOperation(s.registry, 'plan.create', {
        projectId: 'project',
        input: { title: 'Delivery', body: 'Scope and criteria' },
      })
      expect(denied.isError).toBe(true)
      expect(textOf(denied)).toContain('auth/forbidden-capability')
      expect(create).not.toHaveBeenCalled()
    } finally {
      await s.close()
    }
  })

  it('keeps the calls of a child on a shared connection apart from its parent', async () => {
    const s = await setup()
    try {
      const call = (args: Record<string, unknown>) =>
        s.client.callTool({ name: 'projects_session', arguments: args })
      const tasks = [{ title: 'Child step', status: 'in_progress' }]
      setCurrentSession('root')
      const started = await call({
        action: 'start',
        title: 'Worker',
        parent: 'root',
      })
      expect(textOf(started)).toContain(
        'Send `session: child` with every later projects_session update and end.'
      )
      setCurrentSession('other')
      setCurrentSession('root')

      const unnamed = await call({ action: 'update', tasks })
      expect(unnamed.isError).toBe(true)
      expect(textOf(unnamed)).toContain('Bound session: root.')
      expect(textOf(unnamed)).toContain('Open children: child.')
      const unnamedEnd = await call({
        action: 'end',
        outcome: 'completed',
        summary: 'Done',
      })
      expect(unnamedEnd.isError).toBe(true)
      expect(s.update).not.toHaveBeenCalled()
      expect(s.end).not.toHaveBeenCalled()

      const own = await call({ action: 'update', session: 'child', tasks })
      expect(own.isError).toBeFalsy()
      expect(s.update).toHaveBeenLastCalledWith(
        config.organizationId,
        'child',
        expect.objectContaining({ tasks })
      )

      await call({
        action: 'end',
        session: 'child',
        outcome: 'completed',
        summary: 'Done',
      })
      const after = await call({ action: 'update', tasks })
      expect(after.isError).toBeFalsy()
      expect(s.update).toHaveBeenLastCalledWith(
        config.organizationId,
        'root',
        expect.objectContaining({ tasks })
      )
    } finally {
      await s.close()
    }
  })
  it('updates only a direct child it did not start, and stops counting a child ended elsewhere', async () => {
    const s = await setup()
    try {
      const call = (args: Record<string, unknown>) =>
        s.client.callTool({ name: 'projects_session', arguments: args })
      const parents: Record<string, string> = {
        hooked: 'root',
        foreign: 'someone-else',
        grandchild: 'hooked',
      }
      vi.spyOn(s.operator.agentSessions, 'retrieveStatus').mockImplementation(
        async (_org, id) =>
          ({
            data: { id, parentId: parents[id], state: 'active' },
            error: null,
          }) as never
      )
      setCurrentSession('root')
      expect(
        (await call({ action: 'update', session: 'hooked', note: 'Mine' }))
          .isError
      ).toBeFalsy()
      for (const session of ['foreign', 'grandchild']) {
        const refused = await call({ action: 'update', session, note: 'No' })
        expect(textOf(refused)).toContain('does not match the bound session')
      }
      expect(s.update).toHaveBeenCalledTimes(1)

      await call({ action: 'start', title: 'Worker', parent: 'root' })
      s.retrieve.mockResolvedValue({
        data: { id: 'child', state: 'ended' },
        error: null,
      } as never)
      expect(
        (await call({ action: 'update', note: 'Parent again' })).isError
      ).toBeFalsy()
      expect(s.update).toHaveBeenLastCalledWith(
        config.organizationId,
        'root',
        expect.objectContaining({ note: 'Parent again' })
      )
    } finally {
      await s.close()
    }
  })
  it('returns execution and run identifiers in session start text', async () => {
    const emptyDir = mkdtempSync(join(tmpdir(), 'mcp-session-start-'))
    const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(emptyDir)
    const s = await setup()
    try {
      const result = await callOperation(s.registry, 'session.start', {
        title: 'Work',
      })
      expect(textOf(result)).toContain('execution: root')
      expect(textOf(result)).toContain('run: imprun_1')
    } finally {
      cwdSpy.mockRestore()
      rmSync(emptyDir, { recursive: true, force: true })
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
        const result = await callOperation(s.registry, 'session.start', {
          title: 'Identity',
          project: 'PRJ',
          harness: 'claude-code',
          model: 'model',
          reasoningEffort: 'max',
          role: 'reviewer',
        })
        expect(result.isError).toBeFalsy()
        expect(s.start).toHaveBeenCalledWith(
          config.organizationId,
          expect.objectContaining({
            identity: {
              harness: observed ? 'codex-cli' : 'claude-code',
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
              harness: 'codex-cli',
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
      const result = await callOperation(s.registry, 'session.start', {
        title: 'Already started',
        model: 'reported',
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
  it('passes task statuses given on start through', async () => {
    const s = await setup()
    try {
      const root = await callOperation(s.registry, 'session.start', {
        title: 'Build it',
        project: 'PRJ',
        tasks: [{ title: 'One', status: 'done' }, { title: 'Two' }],
      })
      expect(root.isError).toBeFalsy()
      expect(s.start).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({
          tasks: [
            { title: 'One', status: 'done' },
            { title: 'Two', status: 'pending' },
          ],
        })
      )
    } finally {
      await s.close()
    }
  })
  it('starts roots, pre-creates children, credits explicit sessions and clears only the current root', async () => {
    const s = await setup()
    try {
      const root = await callOperation(s.registry, 'session.start', {
        title: 'Build it',
        project: 'PRJ',
        plan: 'Implement',
        stage: 'PLANNING',
        model: 'gpt',
        reasoning_effort: 'high',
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
            harness: 'codex-cli',
            harnessVersion: '1.2.3',
            model: 'gpt',
            reasoningEffort: 'high',
            source: 'reported',
          }),
        })
      )
      expect(s.update).toHaveBeenCalledWith(config.organizationId, 'root', {
        identity: expect.objectContaining({
          harness: 'codex-cli',
          harnessVersion: '1.2.3',
          source: 'observed',
        }),
      })
      expect(textOf(root)).toContain(
        'To give another agent work, use the delegate.start workflow or launch it with the Brief id in its prompt.'
      )
      const child = await callOperation(s.registry, 'session.start', {
        title: 'Worker',
        parent: 'root',
        role: 'worker',
        harness: 'claude-code',
      })
      expect(getCurrentSession()).toBe('root')
      expect(textOf(child)).toContain(
        '876 tracking — your session: child.\nDo not call session.start.'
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
      await callOperation(s.registry, 'session.update', {
        session: 'child',
        tasks: { title: 'Implement', status: 'DONE' },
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
      const report = await callOperation(s.registry, 'execution.report', {
        execution: 'child',
        bodyMarkdown: 'Implemented and verified',
        status: 'final',
        result: 'completed',
        sourceRef: 'child:final',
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
      await callOperation(s.registry, 'session.end', {
        session: 'child',
        outcome: 'COMPLETED',
        summary: 'Done',
        changed_paths: 'src/file.ts',
      })
      expect(s.end).toHaveBeenLastCalledWith(config.organizationId, 'child', {
        outcome: 'completed',
        summary: 'Done',
        changedPaths: ['src/file.ts'],
      })
      expect(getCurrentSession()).toBe('root')
      await callOperation(s.registry, 'session.end', {
        outcome: 'completed',
        summary: 'Done',
      })
      expect(getCurrentSession()).toBeUndefined()
    } finally {
      await s.close()
    }
  })
  it('ends session.end with the Documentation requirement line, and with nothing when the module is off', async () => {
    const s = await setup()
    try {
      setCurrentSession('root')
      const open = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
      })
      expect(s.runContext).toHaveBeenCalledWith(expect.any(String), 'imprun_1')
      expect(textOf(open)).toContain(
        '\nDocs: 1 pages required at depth standard. Next: docs.check with your changed paths.'
      )
      s.requirementReason.current = undefined
      const off = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
      })
      expect(textOf(off)).not.toContain('Docs:')
    } finally {
      await s.close()
    }
  })
  // Regression: PROJ-1604, a chat without a session could end any session.
  it.each([
    ['a top-level session', { parentId: null }, false],
    ['a worker of another conversation', { nativeRef: 'claude:own' }, false],
    ['a worker with a process', { processStatus: 'running' }, false],
    ['a worker session that only has its id', {}, true],
  ])(
    'asks, for a chat without a session, whether it may end %s',
    async (_which, session, allowed) => {
      const s = await setup()
      vi.spyOn(s.operator.agentSessions, 'retrieveStatus').mockResolvedValue({
        data: {
          id: 'agex_named',
          revision: 'rev_1',
          parentId: 'agex_root',
          nativeRef: null,
          processStatus: null,
          ...session,
        },
        error: null,
      } as never)
      try {
        const result = await callOperation(s.registry, 'session.end', {
          session: 'agex_named',
          outcome: 'cancelled',
          summary: 'Done',
        })
        expect(Boolean(result.isError)).toBe(!allowed)
        expect(s.end).toHaveBeenCalledTimes(allowed ? 1 : 0)
      } finally {
        await s.close()
      }
    }
  )

  it('passes endReason and endDetail through session.end', async () => {
    const s = await setup()
    try {
      setCurrentSession('child')
      await callOperation(s.registry, 'session.end', {
        session: 'child',
        outcome: 'failed',
        summary: 'Stopped',
        endReason: 'permission-denied',
        endDetail: 'No write access',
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
      const rejected = await callOperation(s.registry, 'session.end', {
        session: 'child',
        outcome: 'cancelled',
        summary: 'x',
        endReason: 'auto-ended',
      })
      expect(rejected.isError).toBe(true)
    } finally {
      await s.close()
    }
  })
  it('returns concise field validation and missing-session errors', async () => {
    const s = await setup()
    try {
      const invalid = await callOperation(s.registry, 'session.update', {
        stage: 'wrong',
      })
      const message = textOf(invalid)
      expect(message.split('\n')[0]).toContain(
        'stage: accepted values: planning, implementing, verifying, reviewing, blocked, waiting'
      )
      expect(message).toContain(
        'Shape: projects_describe {"resource":"session","action":"update"}'
      )
      const missing = await callOperation(s.registry, 'session.end', {
        outcome: 'completed',
        summary: 'Done',
      })
      expect(textOf(missing)).toContain('session: supply a session id')
    } finally {
      await s.close()
    }
  })
  it('limits worker lists to the bound session', async () => {
    const s = await setup(workerPrincipal())
    try {
      await callOperation(s.registry, 'session.list', { root: 'other' })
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
      const result = await callOperation(s.registry, 'session.list', {})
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
      const first = await callOperation(s.registry, 'session.list', {})
      expect(first.structuredContent).toMatchObject({
        hasMore: true,
        nextStartingAfter: 'session-24',
      })
      const next = await callOperation(s.registry, 'session.list', {
        startingAfter: 'session-24',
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
    const s = await setup(workerPrincipal())
    vi.spyOn(s.operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    try {
      const result = await callOperation(s.registry, 'execution.report', {
        execution: 'child',
        bodyMarkdown: 'Implemented and verified',
        status: 'final',
        result: 'completed',
      })
      expect(result.isError).toBeFalsy()
      expect(result.structuredContent).toHaveProperty(
        'report.executionId',
        'child'
      )
      expect(textOf(result)).not.toContain('call session.start')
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
      ['My Tool', 'my tool'],
    ])
      expect(harnessCatalogKey(name!)).toBe(key)
  })
})

describe('bundled role defaults', () => {
  it('ships safe text and matching resources', async () => {
    const s = await setup()
    try {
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

  it('forwards T3 threadRef, t3Thread, and machineId on session.start when present', async () => {
    const homeDir = mkdtempSync(`${tmpdir()}/mcp-t3-`)
    const machineUuid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
    mkdirSync(join(homeDir, '.876'), { recursive: true })
    writeFileSync(join(homeDir, '.876', 'machine-id'), `${machineUuid}\n`)
    vi.stubEnv('T3_THREAD_ID', 'thr_mcp_env')
    setCurrentSession(undefined)
    const s = await setup()
    try {
      setCurrentPidEntry(null, homeDir)
      const res = await callOperation(s.registry, 'session.start', {
        title: 'MCP T3 session',
        project: 'PRJ',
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

  it('formats session.end missing-changeset notices and required warnings (I41)', async () => {
    const noticeMsg =
      'Release note missing: you changed @876/billing (2 files) without a changeset. Add one with `pnpm changeset`, or call change_entry.create. Skip this for tests, docs or refactors with no visible effect.'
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
      setCurrentSession('root')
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
      const advisory = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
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
      const requiredRes = await callOperation(s.registry, 'session.end', {
        session: 'root',
        outcome: 'completed',
        summary: 'Done',
      })
      expect((requiredRes.content[0] as { text: string }).text).toContain(
        `Warning (required): ${noticeMsg}`
      )
    } finally {
      await s.close()
    }
  })

  it('returns a compact session.update payload under 4 KB for 20 children', async () => {
    const s = await setup()
    const makeChild = (i: number, ended = false) => ({
      id: `agex_child_${String(i).padStart(2, '0')}_1234567890`,
      rootId: 'root',
      parentId: 'root',
      depth: 1,
      projectId: 'prj_1',
      issueId: `iss_${i}`,
      issueKey: `PROJ-${100 + i}`,
      runId: 'imprun_1',
      goalId: null,
      title: `Worker ${i} performing a very detailed task description ${'x'.repeat(200)}`,
      stage: 'implementing',
      state: ended ? 'ended' : 'active',
      outcome: ended ? 'completed' : null,
      summary: 'big summary '.repeat(40),
      note: 'big note '.repeat(40),
      identity: {
        harness: { value: 'codex', source: 'observed' },
        harnessVersion: { value: '0.1.0', source: 'observed' },
        model: { value: 'gpt-5', source: 'observed' },
        reasoningEffort: { value: 'high', source: 'observed' },
        role: 'implementer',
        typeName: null,
      },
      assignment: {
        task: { id: `tsk_${i}`, title: 'Do work' },
        brief: { id: `brf_${i}`, key: `phase-child-${i}`, title: `Child ${i}` },
      },
      briefId: `brf_${i}`,
      briefKey: `phase-child-${i}`,
      taskCounts: { total: 4, done: 2 },
      currentTask: 'Do work',
      tasks: Array.from({ length: 10 }, (_, t) => ({
        id: `t_${i}_${t}`,
        title: `Subtask ${t} ${'y'.repeat(120)}`,
        status: 'in_progress',
        position: t,
      })),
      startedAt: '2026-11-18T00:00:00Z',
      lastActivityAt: '2026-11-18T00:01:00Z',
      endedAt: ended ? '2026-11-18T00:02:00Z' : null,
    })
    s.update.mockResolvedValueOnce({
      data: {
        id: 'root',
        runId: 'imprun_1',
        issueId: 'iss_root',
        issueKey: 'PROJ-1',
        title: 'Orchestrator run',
        stage: 'implementing',
        state: 'active',
        outcome: null,
        identity: { role: 'orchestrator' },
        taskCounts: { total: 5, done: 3 },
        runSteps: Array.from({ length: 20 }, (_, i) => ({
          id: `stp_${i}`,
          title: 'Heavy runStep'.repeat(20),
        })),
        tasks: Array.from({ length: 15 }, (_, i) => ({
          id: `rt_${i}`,
          title: 'Heavy task'.repeat(20),
        })),
        children: [
          ...Array.from({ length: 20 }, (_, i) => makeChild(i, false)),
          makeChild(99, true),
        ],
      } as never,
      error: null,
    })
    try {
      setCurrentSession('root')
      const updated = await callOperation(s.registry, 'session.update', {
        session: 'root',
        stage: 'implementing',
      })
      expect(updated.isError).toBeFalsy()
      const payloadSize = Buffer.byteLength(
        JSON.stringify(updated.structuredContent),
        'utf8'
      )
      expect(payloadSize).toBeLessThan(4096)
      expect(updated.structuredContent).toMatchObject({
        id: 'root',
        sessionId: 'root',
        stage: 'implementing',
        state: 'active',
        taskCounts: { total: 5, done: 3 },
      })
      const openChildren = (
        updated.structuredContent as {
          openChildren: Array<{
            id: string
            state: string
            briefKey: string | null
          }>
        }
      ).openChildren
      expect(openChildren).toHaveLength(20)
      expect(openChildren[0]).toEqual({
        id: 'agex_child_00_1234567890',
        state: 'active',
        briefKey: 'phase-child-0',
      })
      expect(openChildren.some((c) => c.id.includes('99'))).toBe(false)
      expect(updated.structuredContent).not.toHaveProperty('children')
      expect(updated.structuredContent).not.toHaveProperty('runSteps')
    } finally {
      await s.close()
    }
  })

  const liveRecord = (id: string) => ({
    object: 'live.orchestrator' as const,
    id,
    title: 'Orchestrate',
    state: 'running' as const,
    health: 'active' as const,
    outcome: null,
    stage: 'implementing' as const,
    project: 'prj_1',
    goal: null,
    issues: ['iss_1'],
    issue_keys: ['PROJ-1'],
    run: 'imprun_1',
    user: 'usr_me',
    harness: 'claude-code',
    model: 'claude-opus-5-5',
    effort: 'high',
    account: 'claude4',
    agent_counts: {
      queued: 0,
      running: 1,
      finished: 0,
      failed: 0,
      total: 1,
    },
    todo_state: 'none' as const,
    todo_counts: { done: 0, total: 0 },
    current_todo: null,
    activity: null,
    started_at: 1,
    last_active_at: 1,
    ended_at: null,
  })
  const liveList = (ids: string[], has_more = false) => ({
    object: 'list' as const,
    url: '/v1/organizations/org/delivery/live/orchestrators',
    has_more,
    cursor: 'lc_1',
    data: ids.map(liveRecord),
  })

  it('answers session.live with one line for each record and the list object', async () => {
    const s = await setup()
    const data = liveList(['agex_orch'])
    const list = vi
      .spyOn(s.operator.live.orchestrators, 'list')
      .mockResolvedValue({ data, error: null })
    try {
      const res = await callOperation(s.registry, 'session.live', {
        scope: 'team',
        machine: 'mach_hz',
      })
      expect(list).toHaveBeenCalledWith(config.organizationId, {
        scope: 'team',
        machine: 'mach_hz',
      })
      expect((res.content[0] as { text: string }).text).toBe(
        'agex_orch running PROJ-1 Orchestrate [claude-code, claude-opus-5-5, high, claude4] agents 1 running\ncursor lc_1'
      )
      expect(res.structuredContent).toEqual(data)
    } finally {
      await s.close()
    }
  })

  it('refuses session.live inputs that do not fit together, naming both', async () => {
    const s = await setup()
    const list = vi.spyOn(s.operator.live.orchestrators, 'list')
    const agents = vi.spyOn(s.operator.live.orchestrators, 'agents')
    const todos = vi.spyOn(s.operator.live.agents, 'todos')
    const changes = vi.spyOn(s.operator.live, 'changes')
    try {
      for (const [input, names] of [
        [
          { orchestrator: 'agex_1', agent: 'agex_2' },
          ['orchestrator', 'agent'],
        ],
        [{ scope: 'team', orchestrator: 'agex_1' }, ['scope', 'orchestrator']],
        [
          { since: 'lc_1', starting_after: 'agex_1' },
          ['since', 'starting_after'],
        ],
        [{ state: ['running'] }, ['state', 'orchestrator']],
      ] as const) {
        const res = await callOperation(s.registry, 'session.live', input)
        expect(res.isError).toBe(true)
        for (const name of names) expect(textOf(res)).toContain(`\`${name}\``)
      }
      for (const read of [list, agents, todos, changes])
        expect(read).not.toHaveBeenCalled()
    } finally {
      await s.close()
    }
  })

  it('pages session.live through projects_read with cursor', async () => {
    const s = await setup()
    const list = vi
      .spyOn(s.operator.live.orchestrators, 'list')
      .mockResolvedValueOnce({
        data: liveList(['agex_1'], true),
        error: null,
      })
      .mockResolvedValueOnce({ data: liveList(['agex_2']), error: null })
    const read = (extra: Record<string, unknown> = {}) =>
      s.client.callTool({
        name: 'projects_read',
        arguments: { resource: 'session', action: 'live', limit: 1, ...extra },
      })
    try {
      const first = await read()
      expect(textOf(first)).toContain('More: continue after agex_1.')
      const cursor = (first.structuredContent as { nextCursor: string })
        .nextCursor
      const second = await read({ cursor })
      expect(list).toHaveBeenLastCalledWith(config.organizationId, {
        limit: 1,
        starting_after: 'agex_1',
      })
      expect(textOf(second)).toContain('agex_2 running PROJ-1 Orchestrate')
    } finally {
      await s.close()
    }
  })

  it('lists orchestrators with their workers nested under them in the text output', async () => {
    const s = await setup()
    const identity = (harness: string, model: string, role: string | null) => ({
      harness: { value: harness, source: 'observed' },
      harnessVersion: { value: null, source: null },
      model: { value: model, source: 'observed' },
      reasoningEffort: { value: 'high', source: 'observed' },
      role,
    })
    s.list.mockResolvedValueOnce({
      data: {
        sessions: [
          {
            id: 'agex_orchestrator',
            parentId: null,
            stage: 'implementing',
            state: 'active',
            title: 'Orchestrate the plan',
            identity: identity(
              'claude-code',
              'claude-opus-5-5',
              'orchestrator'
            ),
            runtime: { machineId: 'mach_hz' },
            children: [
              {
                id: 'agex_worker',
                parentId: 'agex_orchestrator',
                stage: 'implementing',
                state: 'active',
                title: 'Build the parser',
                identity: identity('codex', 'gpt-5', 'implementer'),
              },
            ],
          },
        ],
      },
      error: null,
    } as never)
    try {
      const res = await callOperation(s.registry, 'session.list', {})
      expect((res.content[0] as { text: string }).text.split('\n')).toEqual([
        'orchestrator agex_orchestrator implementing active Orchestrate the plan [claude-code, claude-opus-5-5, high, on mach_hz]',
        '  worker agex_worker implementing active Build the parser [codex, gpt-5, high] parent agex_orchestrator',
      ])
    } finally {
      await s.close()
    }
  })

  it('forwards parentId and state in session.list and filters nested trees by parentId', async () => {
    const s = await setup()
    s.list.mockResolvedValueOnce({
      data: {
        sessions: [
          {
            id: 'root',
            parentId: null,
            stage: 'implementing',
            state: 'active',
            title: 'Root',
            children: [
              {
                id: 'child-live',
                parentId: 'root',
                stage: 'implementing',
                state: 'active',
                title: 'Live worker',
              },
              {
                id: 'child-ended',
                parentId: 'root',
                stage: 'verifying',
                state: 'ended',
                title: 'Ended worker',
              },
            ],
          },
        ],
      },
      error: null,
    } as never)
    try {
      const res = await callOperation(s.registry, 'session.list', {
        parentId: 'root',
        state: 'all',
      })
      expect(s.list).toHaveBeenCalledWith(config.organizationId, {
        rootId: undefined,
        parentId: 'root',
        projectId: undefined,
        state: 'all',
      })
      expect(res.structuredContent).toMatchObject({
        sessions: [{ id: 'child-live' }, { id: 'child-ended' }],
      })
    } finally {
      await s.close()
    }
  })

  it('discovers claude-code harness, model, and effort from envelope clientInfo + env + transcript when getClientVersion is unavailable', async () => {
    vi.stubEnv('CLAUDECODE', '1')
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'claude-cloud-1')
    vi.stubEnv('CLAUDE_EFFORT', 'medium')
    const claudeProject = join(process.env.HOME!, '.claude', 'projects', 'proj')
    mkdirSync(claudeProject, { recursive: true })
    writeFileSync(
      join(claudeProject, 'claude-cloud-1.jsonl'),
      JSON.stringify({
        type: 'assistant',
        message: { model: 'claude-opus-5-5' },
      })
    )
    const s = await setup()
    vi.spyOn(s.server.server, 'getClientVersion').mockReturnValue(undefined)
    try {
      const result = await withWorkSession(
        {
          mcpReq: {
            envelope: {
              'io.modelcontextprotocol/clientInfo': {
                name: 'claude-code',
                version: '2.1.12',
              },
            },
          },
        },
        async () => {
          expect(requestClientInfo()).toEqual({
            name: 'claude-code',
            version: '2.1.12',
          })
          return callOperation(s.registry, 'session.start', {
            title: 'Cloud orchestrator',
            project: 'PRJ',
            role: 'orchestrator',
          })
        }
      )
      expect(result.isError).toBeFalsy()
      expect(s.start).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({
          identity: {
            harness: 'claude-code',
            harnessVersion: '2.1.12',
            model: 'claude-opus-5-5',
            reasoningEffort: 'medium',
            role: 'orchestrator',
            source: 'reported',
          },
        })
      )
      expect(s.update).toHaveBeenCalledWith(config.organizationId, 'root', {
        identity: {
          harness: 'claude-code',
          harnessVersion: '2.1.12',
          source: 'observed',
        },
      })
      const saved = await readState(process.env.HOME!, 'claude-cloud-1')
      expect(saved).toMatchObject({
        harness: 'claude-code',
        version: '2.1.12',
        model: 'claude-opus-5-5',
        effort: 'medium',
        organizationId: config.organizationId,
        sessionId: 'root',
      })
    } finally {
      await s.close()
    }
  })

  it('backfills null identity harness and model when reusing a live bound session', async () => {
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'claude-reuse-1')
    vi.stubEnv('ANTHROPIC_MODEL', 'claude-sonnet-4-6')
    vi.stubEnv('CLAUDE_EFFORT', 'low')
    await writeState(process.env.HOME!, 'claude-reuse-1', {
      organizationId: config.organizationId,
      harness: 'unknown',
      sessionId: 'existing-root',
    })
    const s = await setup()
    vi.spyOn(s.server.server, 'getClientVersion').mockReturnValue({
      name: 'claude-code',
      version: '2.2.0',
    })
    s.retrieve.mockResolvedValueOnce({
      data: {
        id: 'existing-root',
        runId: 'imprun_1',
        state: 'live',
        identity: {
          harness: { value: null, source: null },
          model: { value: null, source: null },
          reasoningEffort: { value: null, source: null },
        },
      } as never,
      error: null,
    })
    try {
      const result = await callOperation(s.registry, 'session.start', {
        title: 'Reuse existing',
      })
      expect(result.isError).toBeFalsy()
      expect(s.start).not.toHaveBeenCalled()
      expect(s.update).toHaveBeenCalledWith(
        config.organizationId,
        'existing-root',
        {
          identity: {
            harness: 'claude-code',
            harnessVersion: '2.2.0',
            model: 'claude-sonnet-4-6',
            reasoningEffort: 'low',
            role: undefined,
            source: 'reported',
          },
        }
      )
      const saved = await readState(process.env.HOME!, 'claude-reuse-1')
      expect(saved).toMatchObject({
        harness: 'claude-code',
        model: 'claude-sonnet-4-6',
        effort: 'low',
      })
    } finally {
      await s.close()
    }
  })

  it.each([
    { args: { issue: 'PROJ-215' }, placement: { issueKey: 'PROJ-215' } },
    { args: { project: 'STO' }, placement: { projectKey: 'STO' } },
  ])(
    'passes explicit placement through for an existing hook session',
    async ({ args, placement }) => {
      vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'claude-hooked')
      vi.stubEnv('PROJECTS_PROJECT_ID', 'prj_inventory')
      await writeState(process.env.HOME!, 'claude-hooked', {
        organizationId: config.organizationId,
        harness: 'claude-code',
        sessionId: 'root',
      })
      const s = await setup()
      s.retrieve.mockResolvedValueOnce({
        data: {
          id: 'root',
          runId: 'inventory-run',
          state: 'idle',
          nativeRef: 'claude-code:claude-hooked',
        },
        error: null,
      } as never)
      try {
        const tasks = [
          { title: 'Verify the fleet view', status: 'in_progress' },
        ]
        const result = await callOperation(s.registry, 'session.start', {
          title: 'Fleet board',
          role: 'orchestrator',
          tasks,
          ...args,
        })
        expect(result.isError).toBeFalsy()
        const input = s.start.mock.calls[0]?.[1]
        expect(input).toMatchObject({
          ...placement,
          title: 'Fleet board',
          tasks,
          nativeRef: 'claude-code:claude-hooked',
          identity: { role: 'orchestrator' },
        })
        expect(input).not.toHaveProperty('projectId')
        expect(input).not.toHaveProperty('parent')
      } finally {
        await s.close()
      }
    }
  )

  it('moves an adopted hook session on the standing no-Issue bucket to a named Issue without rejecting as bound (PROJ-243)', async () => {
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'claude-bucket')
    vi.stubEnv('PROJECTS_PROJECT_ID', 'prj_inventory')
    await writeState(process.env.HOME!, 'claude-bucket', {
      organizationId: config.organizationId,
      harness: 'claude-code',
      sessionId: 'agex_bucket',
    })
    const s = await setup()
    setCurrentSession('agex_bucket')
    s.retrieve.mockResolvedValueOnce({
      data: {
        id: 'agex_bucket',
        runId: 'run_standing',
        issueId: 'iss_inv_235',
        issueKey: 'INV-235',
        unplanned: true,
        state: 'active',
        nativeRef: 'claude-code:claude-bucket',
        briefId: null,
        parentId: null,
      },
      error: null,
    } as never)
    s.start.mockResolvedValueOnce({
      data: {
        session: {
          id: 'agex_bucket',
          runId: 'run_proj_243',
          issueId: 'iss_proj_243',
          issueKey: 'PROJ-243',
          stage: 'planning',
          state: 'active',
          outcome: null,
        },
        url: 'https://example.test/agents',
        workerBrief: '',
      },
      error: null,
    } as never)
    try {
      const result = await callOperation(s.registry, 'session.start', {
        title: 'Fix PROJ-243',
        issue: 'PROJ-243',
        role: 'orchestrator',
      })
      expect(result.isError, textOf(result)).toBeFalsy()
      expect(s.retrieve).toHaveBeenCalledTimes(1)
      expect(s.start).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({
          title: 'Fix PROJ-243',
          issueKey: 'PROJ-243',
          nativeRef: 'claude-code:claude-bucket',
          identity: expect.objectContaining({ role: 'orchestrator' }),
        })
      )
      expect(getCurrentSession()).toBe('agex_bucket')
    } finally {
      await s.close()
    }
  })

  it('ends a session with a compact result when the API returns a large history', async () => {
    const s = await setup()
    s.end.mockResolvedValueOnce({
      data: {
        id: 'root',
        title: 'Fleet board',
        runId: 'run',
        stage: 'verifying',
        state: 'ended',
        outcome: 'completed',
        endedAt: '2026-11-30T00:00:00Z',
        children: [{ id: 'child', summary: 'x'.repeat(84_000) }],
      },
      error: null,
    } as never)
    try {
      setCurrentSession('root')
      const result = await callOperation(s.registry, 'session.end', {
        outcome: 'completed',
        summary: 'Done',
      })
      expect(result.structuredContent).toMatchObject({
        sessionId: 'root',
        runId: 'run',
        state: 'ended',
        outcome: 'completed',
      })
      expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThan(3_000)
    } finally {
      await s.close()
    }
  })

  it('adopts claude.exe pid entries and falls back to open organization-matched SessionState', async () => {
    const homeDir = mkdtempSync(`${tmpdir()}/mcp-claude-pid-`)
    const io: ProcessIO = {
      platform: 'linux',
      exec: async () => '',
      readFile: async (path) => {
        if (path === '/proc/88/stat')
          return `88 (claude.exe) S 1 ${Array(17).fill('0').join(' ')} 777`
        if (path === '/proc/88/cmdline')
          return 'claude.exe\0--model\0claude-opus-5-5'
        throw new Error('ENOENT')
      },
    }
    try {
      await registerPid(homeDir, {
        pid: 88,
        startTime: '777',
        harness: 'claude-code',
        nativeSessionId: 'claude_88',
        nativeRef: 'claude-code:claude_88',
        executionId: 'agex_claude_exe',
        cwd: homeDir,
        registeredAt: 1,
      })
      setCurrentSession(undefined)
      setCurrentPidEntry(null)
      await adoptPidSession('Claude Code', {}, homeDir, io, 88)
      expect(getCurrentPidEntry()?.executionId).toBe('agex_claude_exe')
      expect(getCurrentSession()).toBe('agex_claude_exe')

      // Without pid entry, adopts open SessionState only when organizationId matches.
      setCurrentSession(undefined)
      setCurrentPidEntry(null)
      await writeState(homeDir, 'native_open_1', {
        organizationId: config.organizationId,
        harness: 'claude-code',
        sessionId: 'agex_from_state',
      })
      await adoptPidSession(
        'Claude Code',
        { CLAUDE_CODE_SESSION_ID: 'native_open_1' },
        homeDir,
        io,
        999,
        'other_org'
      )
      expect(getCurrentSession()).toBeUndefined()
      await adoptPidSession(
        'Claude Code',
        { CLAUDE_CODE_SESSION_ID: 'native_open_1' },
        homeDir,
        io,
        999,
        config.organizationId
      )
      expect(getCurrentSession()).toBe('agex_from_state')
    } finally {
      setCurrentPidEntry(null)
      setCurrentSession(undefined)
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('adopts open native session on local-only gateway calls and throttles activity pings', async () => {
    vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'native_gateway_1')
    await writeState(process.env.HOME!, 'native_gateway_1', {
      organizationId: config.organizationId,
      harness: 'claude-code',
      sessionId: 'ses_gateway_1',
    })
    const operator = createClient()
    const requestSessionsSeen: (string | undefined)[] = []
    const retrieve = vi
      .spyOn(operator.client.agentSessions, 'retrieveStatus')
      .mockImplementation((async () => {
        requestSessionsSeen.push(getRequestSession())
        return {
          data: { id: 'ses_gateway_1', runId: 'run_1', state: 'live' },
          error: null,
        }
      }) as never)
    const { server } = buildProjectsMcpServerWithRegistry(
      config,
      operator.client
    )
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'claude-code', version: '2.1.0' })
    await client.connect(ct)
    try {
      // A failed presence probe must not make the local activity look fresh.
      retrieve.mockResolvedValueOnce({
        data: null,
        error: { code: 'network/offline', message: 'fixture outage' },
      } as never)
      expect(
        (await client.callTool({ name: 'projects_describe', arguments: {} }))
          .isError
      ).not.toBe(true)
      expect(lastSessionActivity('ses_gateway_1')).toBeUndefined()
      retrieve.mockClear()
      // First local-only call adopts ses_gateway_1 from SessionState and pings activity once.
      const d1 = await client.callTool({
        name: 'projects_describe',
        arguments: {},
      })
      expect(d1.isError).not.toBe(true)
      expect(retrieve).toHaveBeenCalledTimes(1)
      expect(requestSessionsSeen).toEqual(['ses_gateway_1'])

      // Second local-only call within 15s is throttled (no duplicate ping).
      const d2 = await client.callTool({
        name: 'projects_describe',
        arguments: { resource: 'issue' },
      })
      expect(d2.isError).not.toBe(true)
      expect(retrieve).toHaveBeenCalledTimes(1)

      // Once 15s elapses, next local-only call pings again.
      noteSessionActivity(
        'ses_gateway_1',
        Date.now() - MCP_ACTIVITY_INTERVAL_MS - 100
      )
      const d3 = await client.callTool({
        name: 'projects_describe',
        arguments: { resource: 'issue', action: 'list' },
      })
      expect(d3.isError).not.toBe(true)
      expect(retrieve).toHaveBeenCalledTimes(2)
      expect(lastSessionActivity('ses_gateway_1')).toBeGreaterThan(
        Date.now() - 5000
      )

      // Ended sessions are never pinged or re-adopted.
      markSessionEnded('ses_gateway_1')
      await client.callTool({
        name: 'projects_describe',
        arguments: {},
      })
      expect(retrieve).toHaveBeenCalledTimes(2)
    } finally {
      await client.close()
      await server.close()
    }
  })

  it('resolves projectKey from .876/project.json on session.start and rejects invalid manifests', async () => {
    const validDir = mkdtempSync(join(tmpdir(), 'mcp-session-manifest-ok-'))
    const invalidDir = mkdtempSync(join(tmpdir(), 'mcp-session-manifest-bad-'))
    const missingDir = mkdtempSync(join(tmpdir(), 'mcp-session-manifest-none-'))
    mkdirSync(join(validDir, '.876'), { recursive: true })
    writeFileSync(
      join(validDir, '.876', 'project.json'),
      JSON.stringify({
        organization: 'org_test_123',
        project: 'INV',
        profile: 'standard-development',
      })
    )
    mkdirSync(join(invalidDir, '.876'), { recursive: true })
    writeFileSync(
      join(invalidDir, '.876', 'project.json'),
      JSON.stringify({ project: 'INV' })
    )

    const s = await setup()
    const cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(validDir)
    try {
      const fromManifest = await callOperation(s.registry, 'session.start', {
        title: 'From manifest',
      })
      expect(fromManifest.isError).not.toBe(true)
      expect(s.start).toHaveBeenLastCalledWith(
        config.organizationId,
        expect.objectContaining({ projectKey: 'INV' })
      )

      // Child sessions with parent skip manifest lookup.
      setCurrentSession(undefined)
      s.start.mockClear()
      await callOperation(s.registry, 'session.start', {
        title: 'Child worker',
        parent: 'root',
      })
      expect(s.start.mock.calls[0]?.[1]).not.toHaveProperty('projectKey')
      expect(s.start.mock.calls[0]?.[1]).not.toHaveProperty('projectId')

      // Invalid manifest fails explicitly without calling API.
      cwdSpy.mockReturnValue(invalidDir)
      setCurrentSession(undefined)
      s.start.mockClear()
      const invalid = await callOperation(s.registry, 'session.start', {
        title: 'Broken manifest',
      })
      expect(invalid.isError).toBe(true)
      expect(textOf(invalid)).toContain('projects/invalid-manifest')
      expect(textOf(invalid)).toContain('Invalid project manifest')
      expect(s.start).not.toHaveBeenCalled()

      // Explicit project bypasses invalid manifest.
      const explicit = await callOperation(s.registry, 'session.start', {
        title: 'Explicit project',
        project: 'PROJ',
      })
      expect(explicit.isError).not.toBe(true)
      expect(s.start).toHaveBeenLastCalledWith(
        config.organizationId,
        expect.objectContaining({ projectKey: 'PROJ' })
      )

      // Missing manifest leaves projectKey omitted.
      cwdSpy.mockReturnValue(missingDir)
      setCurrentSession(undefined)
      s.start.mockClear()
      const missing = await callOperation(s.registry, 'session.start', {
        title: 'Unenrolled repo',
      })
      expect(missing.isError).not.toBe(true)
      expect(s.start.mock.calls[0]?.[1]).not.toHaveProperty('projectKey')
    } finally {
      cwdSpy.mockRestore()
      await s.close()
      rmSync(validDir, { recursive: true, force: true })
      rmSync(invalidDir, { recursive: true, force: true })
      rmSync(missingDir, { recursive: true, force: true })
    }
  })

  it('lets an orchestrator start a session when the API returns newer session fields than this MCP build knows', async () => {
    const emptyField = { value: null, source: null }
    const apiSession = {
      id: 'agex_orch_1',
      rootId: 'agex_orch_1',
      parentId: null,
      depth: 0,
      projectId: 'prj_1',
      issueId: 'iss_1',
      issueKey: 'PRJ-1',
      runId: 'imprun_1',
      goalId: null,
      title: 'Coordinate batch',
      stage: 'planning',
      executionStatus: 'running',
      state: 'active',
      outcome: null,
      summary: null,
      note: null,
      identity: {
        harness: { value: 'codex', source: 'reported' },
        harnessVersion: { value: '1.2.3', source: 'reported' },
        model: emptyField,
        reasoningEffort: emptyField,
        role: 'orchestrator',
      },
      attempts: [
        {
          issueId: 'iss_1',
          executionId: 'agex_prior_1',
          number: 1,
          outcome: 'completed',
          briefId: 'brf_1',
          briefRevision: 2,
        },
      ],
      taskCounts: { total: 0, done: 0 },
      currentTask: null,
      startedAt: '2026-10-24T00:00:00Z',
      lastActivityAt: null,
      endedAt: null,
      newerApiMetadata: { schemaVersion: 99 },
    }
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input) => {
        const url = String(input)
        if (url.endsWith('/delivery/agent-sessions')) {
          return new Response(
            JSON.stringify({
              data: {
                session: apiSession,
                url: 'https://example.test/agents/agex_orch_1',
                workerBrief: 'x'.repeat(700),
                newerEnvelopeField: true,
              },
              error: null,
            }),
            { headers: { 'content-type': 'application/json' } }
          )
        }
        if (url.endsWith('/delivery/agent-sessions/agex_orch_1/update')) {
          return new Response(
            JSON.stringify({ data: apiSession, error: null }),
            { headers: { 'content-type': 'application/json' } }
          )
        }
        if (url.endsWith('/delivery/fleet')) {
          return new Response(
            JSON.stringify({
              data: {
                machines: [],
                protectedRules: [],
                suspendedRoutes: [],
                accounts: [],
              },
              error: null,
            }),
            { headers: { 'content-type': 'application/json' } }
          )
        }
        return new Response(
          JSON.stringify({ data: { object: 'list', data: [] }, error: null }),
          { headers: { 'content-type': 'application/json' } }
        )
      })

    const operator = buildProjectsOperatorClient({
      ...config,
      delegationToken: 'test-token',
    })
    const { server } = buildProjectsMcpServerWithRegistry(config, operator)
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    const client = new Client({ name: 'Codex CLI', version: '1.2.3' })
    await client.connect(ct)

    try {
      const result = await client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'start',
          title: 'Coordinate batch',
          role: 'orchestrator',
          issue: 'PRJ-1',
          stage: 'planning',
        },
      })
      expect(result.isError).not.toBe(true)
      expect(textOf(result)).not.toContain('projects/client-outdated')
      expect(textOf(result)).toContain('execution: agex_orch_1')
      expect(textOf(result)).toContain('run: imprun_1')
      expect(getCurrentSession()).toBe('agex_orch_1')
      expect(fetchSpy).toHaveBeenCalled()
    } finally {
      await client.close()
      await server.close()
    }
  })
})
