import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  processStartTime,
  readPidEntry,
  registerPid,
} from '@876/projects/agent-lineage'
import { writeState } from '@876/projects/agent-session-state'
import { buildLaunchRecipe, launchRexRecipe } from '@876/agent-runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getCurrentSession,
  setCurrentPidEntry,
  setCurrentSession,
} from '../agent-session-tools.js'
import { mockIssue } from '../handlers.test-fixtures.js'
import { callOperation } from '../test-support/operations.js'
import { connectedGateway, extra, textOf } from './test-support.js'
import {
  getReportedSessionRole,
  handleSession,
  resetReportedSessionRole,
} from './session.js'
import { depsOf } from './test-support.js'

vi.mock('@876/agent-runtime', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  buildLaunchRecipe: vi.fn(),
  launchRexRecipe: vi.fn(),
}))

const mockRun = {
  object: 'projects.run' as const,
  id: 'imprun_1',
  tenantId: 'tnt_123',
  issueId: 'iss_123',
  projectId: 'prj_console',
  number: 1,
  title: 'First run',
  status: 'implementing' as const,
  strategy: 'delegated' as const,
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

const mockBrief = {
  kind: 'implementation' as const,
  object: 'projects.brief' as const,
  id: 'impbrf_1',
  tenantId: 'tnt_123',
  runId: 'imprun_1',
  stepId: 'impstp_1',
  key: 'schema-brief',
  title: 'Schema brief',
  bodyMarkdown: 'Write the Prisma schema.',
  objective: null,
  status: 'dispatched' as const,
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

const mockExecution = {
  object: 'projects.execution' as const,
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
  role: 'implementer' as const,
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
  attributionResolution: 'unknown' as const,
  status: 'running' as const,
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
beforeEach(() => {
  setCurrentSession(undefined)
  resetReportedSessionRole()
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
  await close?.()
  close = undefined
})

const sessionData = {
  id: 'ses_1',
  title: 'Gateway work',
  stage: 'implementing',
  state: 'live',
  outcome: 'completed',
  runId: null,
  identity: { role: 'agent' },
}

async function gateway() {
  const g = await connectedGateway()
  close = g.close
  return g
}

describe('projects_session', () => {
  it.each([false, true])(
    'binds delegation to the session started without execution env IDs (thread metadata: %s)',
    async (threaded) => {
      const homeDir = mkdtempSync(join(tmpdir(), 'mcp-delegate-session-'))
      vi.stubEnv('HOME', homeDir)
      vi.mocked(buildLaunchRecipe).mockResolvedValue({
        expiresAt: 1_800_000_000,
        executionId: 'agex_delegate_child',
        label: 'agex_delegate_child',
        machine: 'fixture',
        runtime: 'rex',
        cwd: '/checkout',
        command: ['claude'],
        envFile: '/private/env.json',
        after: [],
        route: {
          harness: 'claude',
          model: 'claude-sonnet-5-5',
          effort: 'high',
          account: 'claude2',
        },
        warnings: [],
        checks: [],
        advice: {
          usage: [],
          machine: {
            availableMemoryMb: 4000,
            readAt: '2026-12-19T00:00:00Z',
            runningWorkers: 0,
          },
          suggestion: null,
        },
      })
      vi.mocked(launchRexRecipe).mockResolvedValue({
        blockRef: 'block:fixture',
        pid: 123,
        machineId: 'fixture-machine',
        bindingRecorded: true,
      })
      const g = await connectedGateway()
      close = g.close
      g.fetchMock.mockImplementation(async () =>
        Response.json(
          {
            data: null,
            error: { code: 'projects/not-found', message: 'Not found' },
          },
          { status: 404 }
        )
      )
      const session = {
        ...sessionData,
        id: threaded ? 'agex_thread_parent' : 'agex_stdio_parent',
        state: 'active',
      }
      vi.spyOn(g.operator.agentSessions, 'start').mockResolvedValue({
        data: { session, url: 'https://example.test/agents' },
        error: null,
      } as never)
      vi.spyOn(g.operator.agentSessions, 'retrieveStatus').mockResolvedValue({
        data: session,
        error: null,
      } as never)
      vi.spyOn(g.operator.agentSessions, 'end').mockResolvedValue({
        data: { ...session, state: 'ended' },
        error: null,
      } as never)
      const create = vi
        .spyOn(g.operator.delivery.delegations, 'create')
        .mockResolvedValue({
          data: {
            taskId: 'agex_delegate_child',
            executionId: 'agex_delegate_child',
            runId: 'run_delegate',
            status: 'queued',
            workState: 'none',
            hasPendingQuestion: false,
          },
          error: null,
        } as never)
      const meta = threaded ? { _meta: { threadId: 'delegating-thread' } } : {}
      const delegate = (metadata = meta) =>
        g.client.callTool({
          name: 'projects_workflow',
          arguments: {
            name: 'delegate.start',
            input: { task: 'Test delegation' },
          },
          ...metadata,
        })
      const refusal = {
        error: {
          code: 'auth/missing-caller-identity',
          message: 'Call projects_session start and retry.',
        },
      }

      try {
        const missing = await delegate()
        expect(missing.structuredContent).toMatchObject(refusal)
        expect(textOf(missing)).toMatch(
          /Call projects_session start and retry\.$/
        )
        const started = await g.client.callTool({
          name: 'projects_session',
          arguments: { action: 'start', title: 'Delegating', project: 'PRJ' },
          ...meta,
        })
        expect(started.isError, textOf(started)).toBeFalsy()
        if (threaded) {
          const other = await delegate({ _meta: { threadId: 'other-thread' } })
          expect(other.structuredContent).toMatchObject(refusal)
        }
        expect(create).not.toHaveBeenCalled()

        const result = await delegate()
        expect(result.isError, textOf(result)).toBeFalsy()
        expect(create).toHaveBeenCalledWith(
          g.config.organizationId,
          expect.objectContaining({ parentExecutionId: session.id })
        )
        expect(buildLaunchRecipe).toHaveBeenCalledWith(
          expect.objectContaining({ executionId: 'agex_delegate_child' })
        )
        expect(launchRexRecipe).toHaveBeenCalledOnce()

        const ended = await g.client.callTool({
          name: 'projects_session',
          arguments: {
            action: 'end',
            outcome: 'completed',
            summary: 'Delegation check finished',
          },
          ...meta,
        })
        expect(ended.isError, textOf(ended)).toBeFalsy()
        expect((await delegate()).structuredContent).toMatchObject(refusal)
        expect(create).toHaveBeenCalledTimes(1)
      } finally {
        vi.mocked(buildLaunchRecipe).mockReset()
        vi.mocked(launchRexRecipe).mockReset()
        rmSync(homeDir, { recursive: true, force: true })
      }
    }
  )

  it('maps start fields onto session.start with tasks as the plan', async () => {
    const g = await gateway()
    const op = g.registry.get('session.start')!
    const handler = vi.spyOn(op, 'handler').mockResolvedValue({
      content: [{ type: 'text', text: 'session: ses_1' }],
      structuredContent: { sessionId: 'ses_1', notices: ['Took over 1.'] },
    })
    const result = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Gateway work',
        role: 'orchestrator',
        issue: 'PROJ-1',
        stage: 'planning',
        tasks: [
          { title: 'one', status: 'pending' },
          { title: 'two', status: 'in_progress' },
        ],
      },
    })
    expect(handler.mock.calls[0]![0]).toEqual({
      title: 'Gateway work',
      role: 'orchestrator',
      issue: 'PROJ-1',
      stage: 'planning',
      tasks: [
        { title: 'one', status: 'pending' },
        { title: 'two', status: 'in_progress' },
      ],
    })
    expect(textOf(result).split('\n')[0]).toBe('session.start: Gateway work')
    // The short answer keeps what the start took over.
    expect(result.structuredContent).toEqual({
      sessionId: 'ses_1',
      notices: ['Took over 1.'],
    })
    expect(textOf(result)).not.toContain('Accounts')
    const detail = await g.client.callTool({
      name: 'projects_session',
      arguments: { action: 'start', title: 'Gateway work', view: 'detail' },
    })
    expect(detail.structuredContent).toMatchObject({
      fleetContext: {
        accounts: expect.any(Array),
        machines: expect.any(Array),
      },
    })
  })

  it('maps update and end fields', async () => {
    const g = await gateway()
    const update = vi
      .spyOn(g.registry.get('session.update')!, 'handler')
      .mockResolvedValue({
        content: [{ type: 'text', text: 'ok' }],
      })
    const end = vi
      .spyOn(g.registry.get('session.end')!, 'handler')
      .mockResolvedValue({
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: { sessionId: 'ses_1' },
      })
    const tasks = [{ title: 'one', status: 'in_progress' as const }]
    await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        stage: 'verifying',
        note: 'halfway',
        tasks,
      },
    })
    expect(update.mock.calls[0]![0]).toEqual({
      stage: 'verifying',
      note: 'halfway',
      tasks,
    })
    const result = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'end',
        outcome: 'completed',
        summary: 'Done',
        changedPaths: ['a.ts'],
        acknowledgements: [
          { childId: 'ses_2', reason: 'cancelled on purpose' },
        ],
      },
    })
    expect(end.mock.calls[0]![0]).toEqual({
      outcome: 'completed',
      summary: 'Done',
      changedPaths: ['a.ts'],
      acknowledgements: [{ childId: 'ses_2', reason: 'cancelled on purpose' }],
    })
    expect(textOf(result).split('\n')[0]).toBe('session.end: ses_1')
  })

  it('reads content as the title of a task unless both are sent with different text', async () => {
    const g = await gateway()
    setCurrentSession('ses_1')
    const update = vi
      .spyOn(g.operator.agentSessions, 'update')
      .mockResolvedValue({ data: sessionData, error: null } as never)
    const fromContent = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        tasks: [{ content: 'one', status: 'in_progress' }],
      },
    })
    expect(fromContent.isError, textOf(fromContent)).not.toBe(true)
    expect(update).toHaveBeenCalledWith(
      g.config.organizationId,
      'ses_1',
      expect.objectContaining({
        tasks: [{ title: 'one', status: 'in_progress' }],
      })
    )
    const sameText = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        tasks: [{ title: 'one', content: 'one', status: 'done' }],
      },
    })
    expect(sameText.isError, textOf(sameText)).not.toBe(true)
    const differentText = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        tasks: [{ title: 'one', content: 'two', status: 'done' }],
      },
    })
    expect(differentText.isError).toBe(true)
    expect(textOf(differentText)).toMatch(/content.*title|title.*content/)
  })

  it('rejects a field sent with the wrong action and does not call the operation', async () => {
    const g = await gateway()
    const handlers = ['session.start', 'session.update', 'session.end'].map(
      (id) => vi.spyOn(g.registry.get(id)!, 'handler')
    )
    for (const args of [
      { action: 'start', title: 't', note: 'n' },
      { action: 'update', parent: 'ses_parent' },
      { action: 'end', outcome: 'completed', summary: 's', stage: 'planning' },
    ] as const) {
      const result = await handleSession(depsOf(g), args as never, extra)
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain('Not used by this action; remove:')
    }
    for (const handler of handlers) expect(handler).not.toHaveBeenCalled()
  })

  it('returns what the session.end operation returns', async () => {
    const g = await gateway()
    setCurrentSession('ses_1')
    const end = vi
      .spyOn(g.operator.agentSessions, 'end')
      .mockResolvedValue({ data: sessionData, error: null } as never)
    vi.spyOn(g.operator.delivery.runs, 'context').mockResolvedValue({
      data: {},
      error: null,
    } as never)
    const args = {
      outcome: 'completed',
      summary: 'Done',
      changedPaths: ['a.ts'],
    }
    const direct = await callOperation(g.registry, 'session.end', args)
    setCurrentSession('ses_1')
    const viaGateway = await g.client.callTool({
      name: 'projects_session',
      arguments: { action: 'end', ...args },
    })
    expect(end).toHaveBeenCalledTimes(2)
    const body = (result: { content?: unknown }) =>
      (result.content as { text: string }[])[0]!.text
        .split('\n')
        .slice(2)
        .join('\n')
    expect(viaGateway.isError).toBe(direct.isError)
    expect(body(viaGateway)).toBe(textOf(direct))
    expect(viaGateway.structuredContent).toEqual(direct.structuredContent)
  })

  it('passes tasks with workerExecutionIds cleanly through session.update and surfaces API 4xx param and description errors', async () => {
    const g = await gateway()
    setCurrentSession('ses_1')
    const update = vi.spyOn(g.operator.agentSessions, 'update')
    update.mockResolvedValueOnce({
      data: sessionData,
      error: null,
    } as never)

    const tasks = [
      {
        title: 'Assign workers',
        status: 'in_progress' as const,
        workerExecutionIds: ['agex_1', 'agex_2'],
      },
      {
        title: 'Clear workers',
        status: 'pending' as const,
        workerExecutionIds: [],
      },
    ]
    const okResult = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        tasks,
      },
    })
    expect(okResult.isError).not.toBe(true)
    expect(update).toHaveBeenCalledWith(
      g.config.organizationId,
      'ses_1',
      expect.objectContaining({ tasks })
    )

    update.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'validation/invalid-arguments',
        message:
          'Invalid tasks: workerExecutionIds must reference child executions',
        param: 'tasks.0.workerExecutionIds',
        description: 'Unknown worker execution agex_missing.',
        details: {
          issues: [
            {
              path: 'tasks.0.workerExecutionIds',
              message: 'Unknown worker execution agex_missing.',
            },
          ],
        },
      },
    } as never)
    const errResult = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        tasks: [
          {
            title: 'Assign workers',
            status: 'in_progress',
            workerExecutionIds: ['agex_missing'],
          },
        ],
      },
    })
    expect(errResult.isError).toBe(true)
    expect(textOf(errResult)).toContain(
      'Invalid tasks: workerExecutionIds must reference child executions'
    )
    expect(textOf(errResult)).toContain('Field: tasks.0.workerExecutionIds')
    expect(textOf(errResult)).toContain(
      'Unknown worker execution agex_missing.'
    )
    expect(errResult.structuredContent).toMatchObject({
      error: {
        code: 'validation/invalid-arguments',
        param: 'tasks.0.workerExecutionIds',
        description: 'Unknown worker execution agex_missing.',
      },
    })
  })

  it('accepts explicit session on update/end, refuses it on start, and enforces shared-connection isolation (PROJ-158)', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
        { status: 404 }
      )
    )
    const homeDir = mkdtempSync(join(tmpdir(), 'mcp-proj158-'))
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
      setCurrentPidEntry(pidEntry, homeDir)

      // 1. session is refused on action=start
      const startWithSession = await handleSession(
        depsOf(g),
        { action: 'start', session: 'agex_parent', title: 'Bad' } as never,
        extra
      )
      expect(startWithSession.isError).toBe(true)
      expect(textOf(startWithSession)).toContain('Not used by this action')

      // 2. Parent starts its orchestrator session on this connection
      vi.spyOn(g.operator.agentSessions, 'start').mockResolvedValueOnce({
        data: {
          session: {
            ...sessionData,
            id: 'agex_parent',
            title: 'Parent orchestrator',
            identity: { role: 'orchestrator' },
          },
          url: 'https://example.test/agents',
        },
        error: null,
      } as never)
      const started = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'start',
          title: 'Parent orchestrator',
          project: 'PRJ',
          role: 'orchestrator',
        },
      })
      expect(started.isError).not.toBe(true)
      expect(getCurrentSession()).toBe('agex_parent')
      expect(getReportedSessionRole()).toBe('orchestrator')

      // 3. In-process sub-agent joins a Brief over the same connection
      const attemptSpy = vi
        .spyOn(g.operator.delivery.briefs, 'attempt')
        .mockResolvedValueOnce({
          data: {
            execution: { ...mockExecution, id: 'agex_child' },
            brief: mockBrief,
            attempt: 1,
            created: true,
          },
          error: null,
        })
      vi.spyOn(
        g.operator.delivery.delegation,
        'runtimeUpdate'
      ).mockResolvedValueOnce({ data: { updated: true }, error: null } as never)
      vi.spyOn(g.operator.delivery.briefs, 'context').mockResolvedValueOnce({
        data: {
          object: 'projects.brief-context',
          issue: mockIssue,
          run: mockRun,
          brief: mockBrief,
          step: null,
          decisions: [],
          dependencies: [],
          criteria: [],
          checks: [],
          attempts: [],
          markdown: '# Child assignment',
        },
        error: null,
      } as never)

      const joined = await g.client.callTool({
        name: 'projects_context',
        arguments: { brief: 'impbrf_1', include: ['assignment'] },
      })
      expect(joined.isError).not.toBe(true)
      // Must not pass parent sessionId or nativeRef (which would supersede the parent on the API)
      expect(attemptSpy).toHaveBeenCalledWith('org_test_123', 'impbrf_1', {
        parent: { sessionId: 'agex_parent' },
        requireBriefRun: true,
      })
      // Joining returns the new ID without replacing the parent's binding or PID entry
      expect(getCurrentSession()).toBe('agex_parent')
      expect((await readPidEntry(homeDir, process.pid))?.executionId).toBe(
        'agex_parent'
      )
      expect(textOf(joined)).toContain('session: agex_child')
      expect(textOf(joined)).toContain(
        'Send `session: agex_child` with every later projects_session update and end.'
      )
      expect(textOf(joined)).toContain('execution: agex_child')
      expect(
        (
          joined.structuredContent as {
            assignment?: { data?: { executionId?: string; sessionId?: string } }
          }
        ).assignment?.data
      ).toMatchObject({ executionId: 'agex_child' })
      expect(
        (
          joined.structuredContent as {
            assignment?: { data?: Record<string, unknown> }
          }
        ).assignment?.data
      ).not.toHaveProperty('sessionId')

      // 4. Sub-agent updates and ends its own session with explicit session: 'agex_child'
      const updateSpy = vi
        .spyOn(g.operator.agentSessions, 'update')
        .mockResolvedValue({
          data: { ...sessionData, id: 'agex_child', stage: 'verifying' },
          error: null,
        } as never)
      const endSpy = vi
        .spyOn(g.operator.agentSessions, 'end')
        .mockResolvedValue({
          data: { ...sessionData, id: 'agex_child', state: 'ended' },
          error: null,
        } as never)

      const childUpdate = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'update',
          session: 'agex_child',
          stage: 'verifying',
          note: 'Running checks',
        },
      })
      expect(childUpdate.isError).not.toBe(true)
      expect(updateSpy).toHaveBeenCalledWith(
        'org_test_123',
        'agex_child',
        expect.objectContaining({ stage: 'verifying', note: 'Running checks' })
      )
      expect(getCurrentSession()).toBe('agex_parent')

      const childEnd = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'end',
          session: 'agex_child',
          outcome: 'completed',
          summary: 'Sub-agent finished',
        },
      })
      expect(childEnd.isError).not.toBe(true)
      expect(endSpy).toHaveBeenCalledWith(
        'org_test_123',
        'agex_child',
        expect.objectContaining({
          outcome: 'completed',
          summary: 'Sub-agent finished',
        })
      )
      // Ending the child must leave parent binding and role untouched
      expect(getCurrentSession()).toBe('agex_parent')
      expect(getReportedSessionRole()).toBe('orchestrator')

      // 5. Mismatch is refused: acting on an unrelated session is denied
      updateSpy.mockClear()
      endSpy.mockClear()
      const spoofedUpdate = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'update',
          session: 'agex_unrelated',
          stage: 'blocked',
        },
      })
      expect(spoofedUpdate.isError).toBe(true)
      expect(textOf(spoofedUpdate)).toContain(
        'does not match the bound session'
      )
      expect(updateSpy).not.toHaveBeenCalled()

      const spoofedEnd = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'end',
          session: 'agex_unrelated',
          outcome: 'cancelled',
          summary: 'Attempted hijack',
        },
      })
      expect(spoofedEnd.isError).toBe(true)
      expect(textOf(spoofedEnd)).toContain('does not match the bound session')
      expect(endSpy).not.toHaveBeenCalled()

      // 6. Tenant isolation: a second organization cannot use org_test_123's owned child
      const otherOrg = await connectedGateway({
        organizationId: 'org_second_999',
      })
      otherOrg.fetchMock.mockImplementation(async () =>
        Response.json(
          {
            data: null,
            error: { code: 'projects/not-found', message: 'Not found' },
          },
          { status: 404 }
        )
      )
      try {
        const otherUpdate = vi.spyOn(otherOrg.operator.agentSessions, 'update')
        const crossTenant = await otherOrg.client.callTool({
          name: 'projects_session',
          arguments: {
            action: 'update',
            session: 'agex_child',
            stage: 'implementing',
          },
        })
        expect(crossTenant.isError).toBe(true)
        expect(textOf(crossTenant)).toContain(
          'does not match the bound session'
        )
        expect(otherUpdate).not.toHaveBeenCalled()
      } finally {
        await otherOrg.close()
      }

      // 7. Env-bound worker (PROJECTS_EXECUTION_ID) cannot act on another session, even if currentSession is set
      setCurrentSession('agex_stale_local')
      vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_env_worker')
      const envMismatch = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'update',
          session: 'agex_other_worker',
          stage: 'implementing',
        },
      })
      expect(envMismatch.isError).toBe(true)
      expect(textOf(envMismatch)).toContain('agex_env_worker')
      expect(updateSpy).not.toHaveBeenCalled()

      // Env-bound worker calling start without parent cannot replace PROJECTS_EXECUTION_ID
      const envStartReplace = await g.client.callTool({
        name: 'projects_session',
        arguments: { action: 'start', title: 'Hijack' },
      })
      expect(envStartReplace.isError).toBe(true)
      expect(textOf(envStartReplace)).toContain(
        'you were launched for session agex_env_worker and keep it'
      )
      vi.stubEnv('PROJECTS_EXECUTION_ID', '')

      // 8. Finding 7: child start with parent does not clobber parent reportedRole,
      //    parent-less start while parent is bound is refused, and ending parent preserves two live children
      setCurrentSession(undefined)
      const startSpy = vi
        .spyOn(g.operator.agentSessions, 'start')
        .mockResolvedValueOnce({
          data: {
            session: {
              ...sessionData,
              id: 'agex_p2',
              identity: { role: 'orchestrator' },
            },
            url: 'https://example.test/agents',
          },
          error: null,
        } as never)
        .mockResolvedValueOnce({
          data: {
            session: { ...sessionData, id: 'agex_c1' },
            url: 'https://example.test/agents',
          },
          error: null,
        } as never)
        .mockResolvedValueOnce({
          data: {
            session: { ...sessionData, id: 'agex_c2' },
            url: 'https://example.test/agents',
          },
          error: null,
        } as never)
      const p2 = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'start',
          title: 'P2',
          project: 'PRJ',
          role: 'orchestrator',
        },
      })
      expect(p2.isError).not.toBe(true)
      expect(getReportedSessionRole()).toBe('orchestrator')

      const c1 = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'start',
          title: 'C1',
          parent: 'agex_p2',
          role: 'agent',
        },
      })
      expect(c1.isError).not.toBe(true)
      expect(getReportedSessionRole()).toBe('orchestrator')

      const c2 = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'start',
          title: 'C2',
          parent: 'agex_p2',
          role: 'agent',
        },
      })
      expect(c2.isError).not.toBe(true)
      expect(getReportedSessionRole()).toBe('orchestrator')

      // Calling start without parent while agex_p2 is live is refused without replacing agex_p2
      const startCountBefore = startSpy.mock.calls.length
      const hijackStart = await g.client.callTool({
        name: 'projects_session',
        arguments: { action: 'start', title: 'Unparented subagent' },
      })
      expect(hijackStart.isError).toBe(true)
      expect(startSpy.mock.calls.length).toBe(startCountBefore)
      expect(getCurrentSession()).toBe('agex_p2')

      // Ending parent keeps c1 and c2 active without c1 adopting currentSession; stranger is refused
      const endP2 = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'end',
          session: 'agex_p2',
          outcome: 'completed',
          summary: 'P2 done',
        },
      })
      expect(endP2.isError).not.toBe(true)
      expect(getCurrentSession()).toBeUndefined()

      const c1Upd = await g.client.callTool({
        name: 'projects_session',
        arguments: { action: 'update', session: 'agex_c1', stage: 'verifying' },
      })
      expect(c1Upd.isError).not.toBe(true)
      expect(getCurrentSession()).toBeUndefined()

      const c2Upd = await g.client.callTool({
        name: 'projects_session',
        arguments: { action: 'update', session: 'agex_c2', stage: 'verifying' },
      })
      expect(c2Upd.isError).not.toBe(true)

      updateSpy.mockClear()
      const strangerAfterEnd = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'update',
          session: 'agex_stranger',
          stage: 'blocked',
        },
      })
      expect(strangerAfterEnd.isError).toBe(true)
      expect(updateSpy).not.toHaveBeenCalled()
    } finally {
      setCurrentPidEntry(null)
      setCurrentSession(undefined)
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('lets a parent end its own direct child it did not start once no child process runs (PROJ-218)', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
        { status: 404 }
      )
    )
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_parent')
    const retrieve = vi.spyOn(g.operator.agentSessions, 'retrieveStatus')
    const endSpy = vi.spyOn(g.operator.agentSessions, 'end').mockResolvedValue({
      data: { ...sessionData, id: 'agex_sub', state: 'ended' },
      error: null,
    } as never)
    const childSession = (data: Record<string, unknown>) =>
      retrieve.mockResolvedValue({
        data: {
          ...sessionData,
          id: 'agex_sub',
          parentId: 'agex_parent',
          processStatus: null,
          ...data,
        },
        error: null,
      } as never)
    const endChild = () =>
      g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'end',
          session: 'agex_sub',
          outcome: 'completed',
          summary: 'Sub-agent finished',
        },
      })

    // A hook-registered in-process sub-agent: direct child, no process.
    childSession({})
    const ended = await endChild()
    expect(ended.isError, textOf(ended)).not.toBe(true)
    expect(endSpy).toHaveBeenCalledWith(
      'org_test_123',
      'agex_sub',
      expect.objectContaining({ outcome: 'completed' })
    )

    // A child whose own process still runs is refused; it ends itself.
    endSpy.mockClear()
    childSession({ processStatus: 'running' })
    const running = await endChild()
    expect(running.isError).toBe(true)
    expect(textOf(running)).toContain('does not match the bound session')
    expect(endSpy).not.toHaveBeenCalled()

    // Someone else's child (or a grandchild) is refused.
    childSession({ parentId: 'agex_other' })
    const foreign = await endChild()
    expect(foreign.isError).toBe(true)
    expect(endSpy).not.toHaveBeenCalled()

    // Updates keep the strict binding: only end is widened.
    childSession({})
    const update = await g.client.callTool({
      name: 'projects_session',
      arguments: { action: 'update', session: 'agex_sub', stage: 'blocked' },
    })
    expect(update.isError).toBe(true)
  })

  it('never adopts an ambient native session over a delegated worker principal', async () => {
    const homeDir = mkdtempSync(join(tmpdir(), 'mcp-worker-ambient-'))
    try {
      vi.stubEnv('HOME', homeDir)
      vi.stubEnv('CLAUDE_CODE_SESSION_ID', 'ambient-orchestrator-native')
      await writeState(homeDir, 'ambient-orchestrator-native', {
        organizationId: 'org_test_123',
        harness: 'claude-code',
        sessionId: 'agex_ambient_orchestrator',
      })

      const g = await connectedGateway({
        principal: {
          role: 'worker',
          grant: { executionId: 'agex_worker_1' },
          capabilities: ['execution.self.read', 'execution.self.write'],
          expiresAt: 2_000_000_000,
        },
      })
      close = g.close

      const retrieveSpy = vi
        .spyOn(g.operator.agentSessions, 'retrieve')
        .mockResolvedValue({
          data: { ...sessionData, id: 'agex_worker_1' },
          error: null,
        } as never)
      const updateSpy = vi
        .spyOn(g.operator.agentSessions, 'update')
        .mockResolvedValue({
          data: { ...sessionData, id: 'agex_worker_1', stage: 'verifying' },
          error: null,
        } as never)

      const res = await g.client.callTool({
        name: 'projects_session',
        arguments: {
          action: 'update',
          stage: 'verifying',
          note: 'Worker step',
        },
      })
      expect(res.isError).not.toBe(true)
      expect(updateSpy).toHaveBeenCalledWith(
        'org_test_123',
        'agex_worker_1',
        expect.objectContaining({ stage: 'verifying', note: 'Worker step' })
      )
      for (const call of retrieveSpy.mock.calls) {
        expect(call[1]).not.toBe('agex_ambient_orchestrator')
      }
    } finally {
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('lets a bound orchestrator on the no-Issue bucket move to a real Issue via start or update and lets children follow (PROJ-243)', async () => {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
        { status: 404 }
      )
    )

    // 1. Bound via currentSession (e.g. PID adoption) on the standing no-Issue bucket with nativeRef:
    //    projects_session start naming a real Issue moves the session in place instead of refusing.
    setCurrentSession('agex_bucket_1')
    const retrieveSpy = vi
      .spyOn(g.operator.agentSessions, 'retrieve')
      .mockResolvedValueOnce({
        data: {
          ...sessionData,
          id: 'agex_bucket_1',
          runId: 'run_standing',
          issueId: 'iss_inv_235',
          issueKey: 'INV-235',
          unplanned: true,
          nativeRef: 'claude-code:bucket-1',
          state: 'active',
          briefId: null,
          parentId: null,
        },
        error: null,
      } as never)
    const startSpy = vi
      .spyOn(g.operator.agentSessions, 'start')
      .mockResolvedValueOnce({
        data: {
          session: {
            ...sessionData,
            id: 'agex_bucket_1',
            runId: 'run_proj_243',
            projectId: 'prj_proj',
            issueId: 'iss_proj_243',
            issueKey: 'PROJ-243',
            title: 'Fix PROJ-243',
            state: 'active',
            identity: { role: 'orchestrator' },
          },
          url: 'https://example.test/agents',
        },
        error: null,
      } as never)
      .mockResolvedValueOnce({
        data: {
          session: {
            ...sessionData,
            id: 'agex_child_1',
            parentId: 'agex_bucket_1',
            runId: 'run_proj_243',
            projectId: 'prj_proj',
            issueId: 'iss_proj_243',
            issueKey: 'PROJ-243',
            title: 'Worker',
            state: 'active',
          },
          url: 'https://example.test/agents',
        },
        error: null,
      } as never)

    const movedByStart = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Fix PROJ-243',
        issue: 'PROJ-243',
        role: 'orchestrator',
      },
    })
    expect(movedByStart.isError, textOf(movedByStart)).not.toBe(true)
    expect(retrieveSpy).toHaveBeenCalledWith('org_test_123', 'agex_bucket_1')
    expect(startSpy).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({
        title: 'Fix PROJ-243',
        issueKey: 'PROJ-243',
        nativeRef: 'claude-code:bucket-1',
        identity: expect.objectContaining({ role: 'orchestrator' }),
      })
    )
    expect(textOf(movedByStart)).toContain('session: agex_bucket_1')
    expect(textOf(movedByStart)).toContain('run: run_proj_243')
    expect(textOf(movedByStart)).toContain('issue: PROJ-243')
    expect(getCurrentSession()).toBe('agex_bucket_1')
    expect(getReportedSessionRole()).toBe('orchestrator')

    // Later child created under the moved session follows its Run.
    const child = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Worker',
        parent: 'agex_bucket_1',
      },
    })
    expect(child.isError, textOf(child)).not.toBe(true)
    expect(textOf(child)).toContain('run: run_proj_243')

    // 2. Once on a real Issue (unplanned absent), unparented start naming another Issue is STILL refused.
    retrieveSpy.mockResolvedValueOnce({
      data: {
        ...sessionData,
        id: 'agex_bucket_1',
        runId: 'run_proj_243',
        issueId: 'iss_proj_243',
        issueKey: 'PROJ-243',
        state: 'active',
        briefId: null,
        parentId: null,
      },
      error: null,
    } as never)
    const startCount = startSpy.mock.calls.length
    const refusedAfterMove = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Hijack',
        issue: 'PROJ-999',
      },
    })
    expect(refusedAfterMove.isError).toBe(true)
    // The agent cannot be told from its sub-agent, so both ways out are written.
    expect(textOf(refusedAfterMove)).toContain(
      'session agex_bucket_1 is open on PROJ-243'
    )
    expect(textOf(refusedAfterMove)).toContain(
      '{"action":"end","session":"agex_bucket_1",'
    )
    expect(textOf(refusedAfterMove)).toContain(
      '{"action":"start","title":"Hijack","issue":"PROJ-999","parent":"agex_bucket_1"}'
    )
    expect(refusedAfterMove.structuredContent).toMatchObject({
      error: { code: 'auth/forbidden-capability' },
    })
    expect(
      JSON.stringify(refusedAfterMove.structuredContent).length
    ).toBeLessThan(600)
    expect(startSpy.mock.calls.length).toBe(startCount)

    // 3. Env-bound session on the no-Issue bucket WITHOUT nativeRef moves in place via update (no duplicate start).
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_env_bucket')
    retrieveSpy.mockResolvedValueOnce({
      data: {
        ...sessionData,
        id: 'agex_env_bucket',
        runId: 'run_standing',
        issueId: 'iss_inv_235',
        issueKey: 'INV-235',
        unplanned: true,
        nativeRef: null,
        state: 'active',
        briefId: null,
        parentId: null,
      },
      error: null,
    } as never)
    const updateSpy = vi
      .spyOn(g.operator.agentSessions, 'update')
      .mockResolvedValueOnce({
        data: {
          ...sessionData,
          id: 'agex_env_bucket',
          runId: 'run_proj_243',
          projectId: 'prj_proj',
          issueId: 'iss_proj_243',
          issueKey: 'PROJ-243',
          title: 'Fix PROJ-243',
          state: 'active',
        },
        error: null,
      } as never)

    const movedWithoutNativeRef = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Fix PROJ-243',
        issue: 'PROJ-243',
        role: 'orchestrator',
      },
    })
    expect(
      movedWithoutNativeRef.isError,
      textOf(movedWithoutNativeRef)
    ).not.toBe(true)
    expect(startSpy.mock.calls.length).toBe(startCount)
    expect(updateSpy).toHaveBeenCalledWith(
      'org_test_123',
      'agex_env_bucket',
      expect.objectContaining({
        title: 'Fix PROJ-243',
        issueKey: 'PROJ-243',
        identity: expect.objectContaining({ role: 'orchestrator' }),
      })
    )
    expect(textOf(movedWithoutNativeRef)).toContain('run: run_proj_243')
    expect(textOf(movedWithoutNativeRef)).toContain('issue: PROJ-243')

    // 4. Direct projects_session update with issue forwards issueKey and returns the moved Run & Issue.
    updateSpy.mockResolvedValueOnce({
      data: {
        ...sessionData,
        id: 'agex_env_bucket',
        runId: 'run_proj_243',
        projectId: 'prj_proj',
        issueId: 'iss_proj_243',
        issueKey: 'PROJ-243',
        stage: 'planning',
        state: 'active',
        outcome: null,
      },
      error: null,
    } as never)
    const movedByUpdate = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        issue: 'PROJ-243',
        stage: 'planning',
        role: 'orchestrator',
      },
    })
    expect(movedByUpdate.isError, textOf(movedByUpdate)).not.toBe(true)
    expect(updateSpy).toHaveBeenLastCalledWith(
      'org_test_123',
      'agex_env_bucket',
      expect.objectContaining({
        issueKey: 'PROJ-243',
        stage: 'planning',
        identity: { role: 'orchestrator', source: 'reported' },
      })
    )
    expect(textOf(movedByUpdate)).toContain('run: run_proj_243')
    expect(textOf(movedByUpdate)).toContain('issue: PROJ-243')
    expect(movedByUpdate.structuredContent).toMatchObject({
      sessionId: 'agex_env_bucket',
      runId: 'run_proj_243',
      issueKey: 'PROJ-243',
    })
  })

  it('refuses issue placement on update or start for delegated worker credentials (PROJ-243)', async () => {
    const g = await connectedGateway({
      principal: {
        role: 'worker',
        grant: { executionId: 'agex_worker_1' },
        capabilities: [
          'execution.self.read',
          'execution.self.write',
          'session.start',
        ],
        expiresAt: 2_000_000_000,
      },
    })
    close = g.close
    const updateSpy = vi.spyOn(g.operator.agentSessions, 'update')
    const startSpy = vi.spyOn(g.operator.agentSessions, 'start')

    const deniedUpdate = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'update',
        issue: 'PROJ-243',
      },
    })
    expect(deniedUpdate.isError).toBe(true)
    expect(textOf(deniedUpdate)).toContain('auth/forbidden-capability')
    expect(updateSpy).not.toHaveBeenCalled()

    const deniedStart = await g.client.callTool({
      name: 'projects_session',
      arguments: {
        action: 'start',
        title: 'Escape',
        issue: 'PROJ-243',
      },
    })
    expect(deniedStart.isError).toBe(true)
    expect(textOf(deniedStart)).toContain(
      'you were launched for session agex_worker_1 and keep it'
    )
    expect(textOf(deniedStart)).not.toContain('"action":"end"')
    expect(startSpy).not.toHaveBeenCalled()
  })
})

describe('projects_session after the end of a session', () => {
  const ended = (over: Record<string, unknown> = {}) => ({
    data: {
      ...sessionData,
      id: 'agex_own',
      projectId: 'prj_1',
      issueKey: 'PROJ-1',
      state: 'ended',
      executionStatus: 'completed',
      endReason: null,
      report: null,
      ...over,
    },
    error: null,
  })
  const alreadyEnded = {
    data: null,
    error: {
      code: 'agent-sessions/ended',
      message: 'This agent session has ended.',
    },
  }
  const finalReport = { report: { status: 'final', result: 'completed' } }
  const autoEnded = {
    outcome: 'cancelled',
    endReason: {
      reason: 'auto-ended',
      detail: 'No server activity for one hour.',
    },
  }

  async function setup(session: Record<string, unknown> = {}) {
    const g = await gateway()
    g.fetchMock.mockImplementation(async () =>
      Response.json(
        {
          data: null,
          error: { code: 'projects/not-found', message: 'Not found' },
        },
        { status: 404 }
      )
    )
    vi.spyOn(g.operator.delivery.runs, 'context').mockResolvedValue({
      data: { trackingHealth: { requirements: [] } },
      error: null,
    } as never)
    const retrieve = vi
      .spyOn(g.operator.agentSessions, 'retrieve')
      .mockResolvedValue(ended(session) as never)
    const update = vi.spyOn(g.operator.agentSessions, 'update')
    const end = vi.spyOn(g.operator.agentSessions, 'end')
    const call = (args: Record<string, unknown>) =>
      g.client.callTool({ name: 'projects_session', arguments: args })
    return { g, retrieve, update, end, call }
  }
  const tasks = [{ title: 'one', status: 'done' }]
  const finish = { action: 'end', outcome: 'completed', summary: 'Done' }

  it('saves the to-do list, then ends', async () => {
    const s = await setup({ state: 'active' })
    setCurrentSession('agex_own')
    s.update.mockResolvedValue(ended() as never)
    s.end.mockResolvedValue(ended() as never)
    const result = await s.call({ ...finish, tasks })
    expect(result.isError, textOf(result)).not.toBe(true)
    expect(s.update).toHaveBeenCalledWith('org_test_123', 'agex_own', { tasks })
    expect(s.update.mock.invocationCallOrder[0]).toBeLessThan(
      s.end.mock.invocationCallOrder[0]!
    )
    expect(textOf(result)).not.toContain('not saved')
  })

  it('ends without the to-do list when it cannot be saved, and says so', async () => {
    const s = await setup({ state: 'active' })
    setCurrentSession('agex_own')
    s.update.mockResolvedValue({
      data: null,
      error: { code: 'projects/invalid-request', message: 'Bad task.' },
    } as never)
    s.end.mockResolvedValue(ended() as never)
    const result = await s.call({ ...finish, tasks })
    expect(result.isError).not.toBe(true)
    expect(textOf(result)).toContain('The to-do list was not saved: Bad task.')
  })

  it('saves and ends nothing while a child has no acknowledgement', async () => {
    const child = {
      id: 'agex_child',
      issueId: 'iss_1',
      outcome: null,
      report: null,
    }
    const s = await setup({
      state: 'active',
      identity: { role: 'orchestrator' },
      children: [child],
    })
    setCurrentSession('agex_own')
    s.end.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'agent-sessions/unfinished-children',
        message: 'Unfinished child executions require acknowledgement.',
        details: { children: [child] },
      },
    } as never)
    const refused = await s.call({ ...finish, tasks })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain('agex_child still open')
    expect(s.update).not.toHaveBeenCalled()

    s.update.mockResolvedValue(ended() as never)
    s.end.mockResolvedValue(ended() as never)
    const accepted = await s.call({
      ...finish,
      tasks,
      acknowledgements: [{ childId: 'agex_child', reason: 'reviewed' }],
    })
    expect(accepted.isError, textOf(accepted)).not.toBe(true)
    expect(s.update).toHaveBeenCalledTimes(1)
  })

  it('says what was saved when the end is refused or comes late after the list', async () => {
    const s = await setup({ state: 'active' })
    setCurrentSession('agex_own')
    s.update.mockResolvedValue(ended() as never)
    s.end.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'agent-sessions/unfinished-children',
        message: 'Unfinished child executions require acknowledgement.',
        details: {
          children: [
            { id: 'agex_child', issueId: 'iss_1', outcome: null, report: null },
          ],
        },
      },
    } as never)
    const refused = await s.call({ ...finish, tasks })
    expect(refused.isError).toBe(true)
    expect(textOf(refused)).toContain(
      'The to-do list was saved and the session is still open.'
    )
    expect(textOf(refused)).toContain('agex_child still open')

    s.end.mockResolvedValueOnce(alreadyEnded as never)
    const late = await s.call({ ...finish, tasks })
    expect(late.isError).not.toBe(true)
    expect(textOf(late)).toContain(
      'Only the to-do list from this end was saved.'
    )
  })

  it.each(['iss_open', 'proj-1'])(
    'offers to go on when a start names the open Issue as %s',
    async (issue) => {
      const s = await setup({ state: 'active', issueId: 'iss_open' })
      setCurrentSession('agex_own')
      const refused = await s.call({ action: 'start', title: 'Again', issue })
      expect(refused.isError).toBe(true)
      expect(textOf(refused)).toContain(
        '{"action":"update","session":"agex_own","issue":"PROJ-1"}'
      )
      expect(textOf(refused)).not.toContain('"action":"end"')
    }
  )

  it('lets another chat of the process go on after one chat ended its session', async () => {
    const homeDir = mkdtempSync(join(tmpdir(), 'mcp-two-chats-'))
    vi.stubEnv('HOME', homeDir)
    try {
      const s = await setup({ state: 'active' })
      vi.spyOn(s.g.operator.agentSessions, 'start').mockResolvedValue({
        data: {
          session: { ...sessionData, id: 'agex_own' },
          url: 'https://x.test',
        },
        error: null,
      } as never)
      s.end.mockResolvedValue(ended() as never)
      s.update.mockResolvedValue({
        data: { ...sessionData, id: 'agex_worker' },
        error: null,
      } as never)
      // A chat without a session may write to a worker session that nobody
      // has taken yet, and to no other one.
      vi.spyOn(s.g.operator.agentSessions, 'retrieveStatus').mockResolvedValue({
        data: {
          id: 'agex_worker',
          revision: 'rev_1',
          parentId: 'agex_root',
          nativeRef: null,
          processStatus: null,
        },
        error: null,
      } as never)
      const chat = (threadId: string, args: Record<string, unknown>) =>
        s.g.client.callTool({
          name: 'projects_session',
          arguments: args,
          _meta: { threadId },
        })
      await chat('chat-a', { action: 'start', title: 'A', project: 'PRJ' })
      const done = await chat('chat-a', finish)
      expect(done.isError, textOf(done)).not.toBe(true)
      expect(s.end).toHaveBeenCalledWith(
        'org_test_123',
        'agex_own',
        expect.anything()
      )

      const other = await chat('chat-b', {
        action: 'update',
        session: 'agex_worker',
        stage: 'verifying',
      })
      expect(other.isError, textOf(other)).not.toBe(true)

      // The chat that ended its session still may not write to that one.
      const stranger = await chat('chat-a', {
        action: 'update',
        session: 'agex_worker',
        stage: 'blocked',
      })
      expect(textOf(stranger)).toContain('is not an owned session')
    } finally {
      rmSync(homeDir, { recursive: true, force: true })
    }
  })

  it('answers a second end with the recorded outcome, with and without its id', async () => {
    const s = await setup()
    setCurrentSession('agex_own')
    s.end
      .mockResolvedValueOnce(ended() as never)
      .mockResolvedValue(alreadyEnded as never)
    expect((await s.call(finish)).isError).not.toBe(true)
    for (const id of [{}, { session: 'agex_own' }]) {
      const again = await s.call({ ...finish, ...id, outcome: 'failed', tasks })
      expect(again.isError, textOf(again)).not.toBe(true)
      expect(textOf(again)).toContain('already ended with outcome completed')
      expect(textOf(again)).toContain('stays completed, not failed')
      expect(textOf(again)).toContain('to-do list included')
      expect(again.structuredContent).toMatchObject({ outcome: 'completed' })
    }
  })

  it('accepts a late update after the final report and says nothing was saved', async () => {
    const s = await setup({ ...finalReport, outcome: null })
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_own')
    s.update.mockResolvedValue(alreadyEnded as never)
    const late = await s.call({
      action: 'update',
      note: 'Last',
      role: 'orchestrator',
    })
    expect(late.isError, textOf(late)).not.toBe(true)
    expect(textOf(late)).toContain('Nothing from this update was saved')
    expect(late.structuredContent).toMatchObject({
      notices: [expect.stringContaining('Nothing from this update was saved')],
    })
    expect(getReportedSessionRole()).toBeUndefined()
  })

  it('refuses an update after an automatic end, each time with the start that works', async () => {
    const s = await setup(autoEnded)
    setCurrentSession('agex_own')
    s.update.mockResolvedValue(alreadyEnded as never)
    for (const id of [{}, { session: 'agex_own' }]) {
      const result = await s.call({ action: 'update', ...id, tasks })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain('No server activity for one hour.')
      expect(textOf(result)).toContain(
        'projects_session {"action":"start","title":"Gateway work","issue":"PROJ-1"}'
      )
    }
    const start = vi
      .spyOn(s.g.operator.agentSessions, 'start')
      .mockResolvedValue({
        data: {
          session: { ...sessionData, id: 'agex_new' },
          url: 'https://x.test',
        },
        error: null,
      } as never)
    const started = await s.call({
      action: 'start',
      title: 'Gateway work',
      issue: 'PROJ-1',
    })
    expect(started.isError, textOf(started)).not.toBe(true)
    expect(start).toHaveBeenCalledTimes(1)
  })

  it('tells a launched worker that it cannot start another session', async () => {
    const s = await setup(autoEnded)
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_own')
    s.update.mockResolvedValue(alreadyEnded as never)
    const result = await s.call({ action: 'update', note: 'Still here' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('cannot start another')
    expect(textOf(result)).not.toContain('"action":"start"')
  })

  it('does not tell a caller the outcome of an ended session of somebody else', async () => {
    const s = await setup({
      ...finalReport,
      id: 'agex_other',
      outcome: 'failed',
    })
    s.update.mockResolvedValue(alreadyEnded as never)
    s.end.mockResolvedValue(alreadyEnded as never)
    for (const args of [{ action: 'update', note: 'n' }, finish]) {
      const unbound = await s.call({ ...args, session: 'agex_other' })
      expect(unbound.isError).toBe(true)
      expect(textOf(unbound)).toContain('is not an owned session')
      expect(JSON.stringify(unbound)).not.toContain('failed')
    }
    expect(s.retrieve).not.toHaveBeenCalled()

    setCurrentSession('agex_own')
    vi.spyOn(s.g.operator.agentSessions, 'retrieveStatus').mockResolvedValue({
      data: { id: 'agex_other', parentId: 'agex_stranger' },
      error: null,
    } as never)
    const calls = s.end.mock.calls.length
    const bound = await s.call({ ...finish, session: 'agex_other' })
    expect(textOf(bound)).toContain('does not match the bound session')
    expect(s.end.mock.calls.length).toBe(calls)
  })

  it('starts in a stage that only updates took before', async () => {
    const s = await setup()
    const start = vi
      .spyOn(s.g.operator.agentSessions, 'start')
      .mockResolvedValue({
        data: {
          session: { ...sessionData, id: 'agex_new' },
          url: 'https://x.test',
        },
        error: null,
      } as never)
    const result = await s.call({
      action: 'start',
      title: 'Review',
      issue: 'PROJ-2',
      stage: 'reviewing',
    })
    expect(result.isError, textOf(result)).not.toBe(true)
    expect(start).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ stage: 'reviewing' })
    )
  })
})
