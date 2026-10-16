import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  compactRunContextSchema,
  executionSchema,
  harnessSessionSchema,
  observerStatusSchema,
} from '@876/projects/contracts'
import {
  projectRuntimeGuidance,
  runtimeGuidanceSnapshotSchema,
} from '@876/projects/guidance'
import { createClient, config } from './handlers.test-fixtures'
import {
  invalidateRuntimeGuidance,
  readRuntimeGuidance,
  runtimeGuidanceText,
} from './runtime-guidance'
import { runtimeGuidanceHook } from './runtime-guidance-hook'
import { obligationHash, runtimeHookOutput } from './runtime-guidance-hook'
import { ProjectsRuntimeGuidance } from './opencode-guidance-plugin'
import * as configuration from './config'
import * as server from './server'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const now = 2_000_000_000
const execution = executionSchema.parse({
  object: 'projects.execution',
  id: 'exec_own',
  tenantId: 'tnt',
  runId: 'run',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
  role: 'implementer',
  harnessKey: 'codex',
  harnessVersion: null,
  routeKey: null,
  rawProfile: null,
  modelKey: null,
  rawModelIdentifier: 'reported-model',
  reasoningEffort: null,
  rawReasoningEffort: 'low',
  harnessSessionId: 'hses',
  status: 'running',
  startedAt: now - 20,
  finishedAt: null,
  exitCode: null,
  terminationReason: null,
  reportMarkdown: null,
  reportSummary: null,
  reportResult: null,
  accepted: false,
  createdAt: now - 20,
  updatedAt: now - 20,
})
const session = harnessSessionSchema.parse({
  object: 'projects.harness-session',
  id: 'hses',
  tenantId: 'tnt',
  projectId: 'prj',
  repositoryId: null,
  userId: null,
  harnessKey: 'codex',
  harnessVersion: null,
  clientName: null,
  clientVersion: null,
  externalSessionId: 'native',
  sourceRef: null,
  parentSessionId: null,
  status: 'active',
  startedAt: now - 20,
  endedAt: null,
  lastSeenAt: now,
  metadata: { leaseExecutionId: 'exec_own', leaseObservedAt: now },
  createdAt: now - 20,
  updatedAt: now,
})
const context = compactRunContextSchema.parse({
  object: 'projects.compact-run-context',
  issue: {
    id: 'iss',
    identifier: 'PROJ-680',
    title: 'Runtime',
    status: 'in-progress',
    assigneeUserId: null,
  },
  run: {
    id: 'run',
    number: 1,
    title: 'Runtime',
    status: 'implementing',
    strategy: 'direct',
    harnessSessionId: 'hses',
    executionPattern: 'direct',
    baseRevision: null,
    workingBranch: null,
    planPageId: null,
    planRevisionId: null,
  },
  plan: null,
  steps: [],
  taskCounts: {
    total: 2,
    pending: 0,
    inProgress: 1,
    blocked: 0,
    completed: 1,
    canceled: 0,
    skipped: 0,
  },
  executions: [],
  developmentLinks: [],
  verification: {},
  lifecycle: { canTerminate: false, hardBlockers: [] },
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
})

const unboundObserverStatus = observerStatusSchema.parse({
  object: 'projects.observer-status',
  executionId: 'exec_own',
  observer: null,
  bindingGeneration: null,
  capabilities: [],
  recognizedByClass: {},
  projection: null,
})

function fixture() {
  const { client } = createClient()
  vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
    data: execution,
    error: null,
  })
  vi.spyOn(client.delivery.runs, 'compactContext').mockResolvedValue({
    data: context,
    error: null,
  })
  vi.spyOn(client.delivery.sessions, 'retrieve').mockResolvedValue({
    data: session,
    error: null,
  })
  vi.spyOn(client.runtime, 'observer').mockResolvedValue({
    data: unboundObserverStatus,
    error: null,
  })
  return client
}
afterEach(() => vi.useRealTimers())

describe('Runtime Guidance facts and boundaries', () => {
  it('appends OpenCode guidance only on supported events for the actual bound session', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now * 1000)
    const client = fixture()
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: { ...execution, harnessKey: 'opencode' },
      error: null,
    })
    vi.spyOn(client.delivery.sessions, 'retrieve').mockResolvedValue({
      data: { ...session, harnessKey: 'opencode' },
      error: null,
    })
    const load = vi
      .spyOn(configuration, 'validateConfig')
      .mockReturnValue({ ...config, guidanceMode: 'canary' })
    const create = vi
      .spyOn(server, 'createProjectsOperatorClient')
      .mockReturnValue(client)
    vi.stubEnv('PROJECTS_RUNTIME_GUIDANCE_OPENCODE', '1')
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_own')
    vi.stubEnv('PROJECTS_EXTERNAL_SESSION_ID', 'native')
    try {
      const plugin = await ProjectsRuntimeGuidance()
      const tool = plugin['tool.execute.after']!
      const unrelated = { output: 'original' }
      await tool({ sessionID: 'other', tool: 'read' }, unrelated)
      expect(unrelated.output).toBe('original')
      expect(client.delivery.executions.retrieve).not.toHaveBeenCalled()
      const own = { output: 'original' }
      await tool({ sessionID: 'native', tool: 'read' }, own)
      expect(own.output).toContain('original\n\n876 Projects')
      expect(own.output).toContain('context restored')
      await tool(
        { sessionID: 'native', tool: 'edit' },
        { output: 'edit succeeded' }
      )
      expect(client.delivery.executions.retrieve).toHaveBeenCalledTimes(1)
      plugin.event!({
        event: {
          type: 'session.compacted',
          properties: { sessionID: 'native' },
        },
      })
      const compact = { output: 'check succeeded' }
      await tool({ sessionID: 'native', tool: 'check' }, compact)
      expect(compact.output).toContain('context restored')
      expect(client.delivery.executions.retrieve).toHaveBeenCalledTimes(2)
    } finally {
      vi.unstubAllEnvs()
      load.mockRestore()
      create.mockRestore()
    }
  })
  it('uses only supported output for Codex/Claude boundary fixtures', () => {
    for (const harness of ['codex-cli', 'claude-code'] as const) {
      for (const event of ['SessionStart', 'PostToolUse', 'SubagentStart'])
        expect(runtimeHookOutput(harness, event, 'context', false)).toEqual({
          hookSpecificOutput: {
            hookEventName: event,
            additionalContext: 'context',
          },
        })
      for (const event of ['PreCompact', 'PostCompact', 'SessionEnd'])
        expect(runtimeHookOutput(harness, event, 'context', false)).toEqual({})
      expect(
        runtimeHookOutput(harness, 'PostToolUse', 'context', true)
      ).toEqual({})
    }
    expect(
      runtimeHookOutput('claude-code', 'PostToolUseFailure', 'repair', false)
    ).toEqual({
      hookSpecificOutput: {
        hookEventName: 'PostToolUseFailure',
        additionalContext: 'repair',
      },
    })
    expect(runtimeHookOutput('codex-cli', 'Stop', 'audit', false)).toEqual({
      systemMessage: 'audit',
    })
  })
  it('keeps healthy continuation tiny and emits a populated typed snapshot', () => {
    const snapshot = projectRuntimeGuidance(
      execution,
      context,
      session,
      'tool',
      now
    )
    expect(runtimeGuidanceSnapshotSchema.parse(snapshot)).toEqual(snapshot)
    expect(snapshot.presence.state).toBe('live')
    expect(snapshot.obligations).toEqual([])
    expect(
      runtimeGuidanceText(snapshot, 'tool').split(/\s+/).length
    ).toBeLessThanOrEqual(80)
  })
  it('does not borrow a parent lease or trust future timestamps', () => {
    for (const metadata of [
      { leaseExecutionId: 'parent', leaseObservedAt: now },
      { leaseExecutionId: execution.id, leaseObservedAt: now + 1 },
    ]) {
      const s = projectRuntimeGuidance(
        execution,
        context,
        { ...session, metadata },
        'tool',
        now
      )
      expect(s.presence.state).toBe('offline')
      // A borrowed or future timestamp is not an observation: repair is due.
      expect(s.obligations.map((i) => i.code)).toContain('PRESENCE_MISSING')
    }
  })
  it('derives missing Tasks, verification, phase and branch obligations from recorded facts', () => {
    const s = projectRuntimeGuidance(
      execution,
      {
        ...context,
        taskCounts: { ...context.taskCounts, total: 0 },
        run: { ...context.run, workingBranch: 'feature/runtime' },
        verification: { ...context.verification, pendingChecks: ['check'] },
      },
      session,
      'verification',
      now
    )
    expect(s.obligations.map((i) => i.code)).toEqual([
      'TASKS_MISSING',
      'TASKS_RECONCILE_DUE',
      'RUN_PHASE_RECONCILE',
      'VERIFICATION_PENDING',
      'DEVELOPMENT_LINK_MISSING',
    ])
    expect(
      runtimeGuidanceText(s, 'tool').split(/\s+/).length
    ).toBeLessThanOrEqual(140)
  })
  it('restores assignment at startup/resume/compact and emits the stop audit', () => {
    for (const boundary of ['startup', 'resume', 'compact'] as const) {
      const s = projectRuntimeGuidance(
        execution,
        context,
        session,
        boundary,
        now
      )
      const text = runtimeGuidanceText(s, boundary)
      expect(text).toContain('context restored')
      expect(text).toContain('reported-model/low')
      expect(text).toContain('exec_own')
      expect(text).not.toContain('subsequent renewal')
    }
    const text = runtimeGuidanceText(
      projectRuntimeGuidance(execution, context, session, 'stop', now),
      'stop'
    )
    expect(text).toContain('REPORT_PENDING')
    expect(text).toContain('runs_complete')
    expect(text).toContain('presence last')
  })
  it('denies another delegated Execution before making requests', async () => {
    const client = fixture()
    const delegated = {
      ...config,
      principal: {
        role: 'worker' as const,
        grant: { executionId: 'exec_own', runId: 'run', issueIds: ['iss'] },
        capabilities: null,
        expiresAt: now + 100,
      },
    }
    const result = await readRuntimeGuidance(client, delegated, 'exec_other')
    expect(result.error?.code).toBe('auth/forbidden-capability')
    expect(client.delivery.executions.retrieve).not.toHaveBeenCalled()
  })
  it('throttles ordinary reads, invalidates writes, and refreshes recovery boundaries without mutations', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now * 1000)
    const client = fixture()
    await readRuntimeGuidance(client, config, 'exec_own')
    await readRuntimeGuidance(client, config, 'exec_own')
    expect(client.delivery.executions.retrieve).toHaveBeenCalledTimes(1)
    invalidateRuntimeGuidance(client)
    await readRuntimeGuidance(client, config, 'exec_own')
    await readRuntimeGuidance(client, config, 'exec_own', 'compact')
    expect(client.delivery.executions.retrieve).toHaveBeenCalledTimes(3)
    expect(Object.keys(client.delivery.executions)).not.toContain('heartbeat')
  })
  it('silences lease obligations for bound observer-owned executions', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now * 1000)
    const client = fixture()
    vi.spyOn(client.delivery.sessions, 'retrieve').mockResolvedValue({
      data: { ...session, metadata: {} },
      error: null,
    })
    const bound = (health: string) =>
      observerStatusSchema.parse({
        ...unboundObserverStatus,
        observer: {
          object: 'projects.runtime-observer',
          id: 'rtobs_1',
          projectId: 'prj',
          externalSessionId: 'native',
          harnessKey: 'codex',
          harnessVersion: null,
          health,
          lastHeartbeatAt: now,
          lastRecognizedEventAt: now,
          recognizedEventCount: 3,
          malformedEventCount: 0,
          startedAt: now - 100,
          stoppedAt: null,
        },
        bindingGeneration: 1,
      })
    vi.spyOn(client.runtime, 'observer').mockResolvedValue({
      data: bound('healthy'),
      error: null,
    })
    const healthy = await readRuntimeGuidance(client, config, 'exec_own')
    const healthyCodes =
      healthy.data?.obligations.map((item) => item.code) ?? []
    expect(healthyCodes).not.toContain('PRESENCE_MISSING')
    expect(healthyCodes).not.toContain('PRESENCE_VERIFY_DUE')

    invalidateRuntimeGuidance(client)
    vi.spyOn(client.runtime, 'observer').mockResolvedValue({
      data: bound('blind'),
      error: null,
    })
    const degraded = await readRuntimeGuidance(
      client,
      config,
      'exec_own',
      'startup'
    )
    const degradedCodes =
      degraded.data?.obligations.map((item) => item.code) ?? []
    expect(degradedCodes).toContain('TELEMETRY_DEGRADED')
    expect(degradedCodes).not.toContain('PRESENCE_MISSING')
  })
  it('refreshes hooks after compact and uses documented context outputs only', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now * 1000)
    const client = fixture()
    const directory = await mkdtemp(join(tmpdir(), 'runtime-guidance-'))
    const binding = { executionId: 'exec_own', externalSessionId: 'native' }
    const cfg = { ...config, guidanceMode: 'canary' as const }
    try {
      const start = await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        { session_id: 'native', hook_event_name: 'SessionStart' },
        binding,
        directory
      )
      expect(JSON.stringify(start)).toContain('context restored')
      await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        {
          session_id: 'native',
          hook_event_name: 'PostToolUse',
          tool_name: 'Bash',
          tool_input: 'private prompt',
        },
        binding,
        directory
      )
      expect(client.delivery.executions.retrieve).toHaveBeenCalledTimes(1)
      expect(
        await runtimeGuidanceHook(
          client,
          cfg,
          'codex-cli',
          { session_id: 'native', hook_event_name: 'PostCompact' },
          binding,
          directory
        )
      ).toEqual({})
      const restored = await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        { session_id: 'native', hook_event_name: 'PostToolUse' },
        binding,
        directory
      )
      expect(JSON.stringify(restored)).toContain('context restored')
      expect(JSON.stringify(restored)).not.toContain('private prompt')
      const stop = await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        { session_id: 'native', hook_event_name: 'Stop' },
        binding,
        directory
      )
      expect(stop).toHaveProperty('systemMessage')
      expect(stop).not.toHaveProperty('decision')
      expect(
        await runtimeGuidanceHook(
          client,
          cfg,
          'codex-cli',
          {
            session_id: 'native',
            hook_event_name: 'Stop',
            stop_hook_active: true,
          },
          binding,
          directory
        )
      ).toEqual({})
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('hashes obligations by code, severity, and message', () => {
    expect(obligationHash([])).toBe(obligationHash([]))
    expect(
      obligationHash([{ code: 'A', severity: 'required', message: 'm' }])
    ).not.toBe(obligationHash([]))
    expect(
      obligationHash([{ code: 'A', severity: 'required', message: 'm' }])
    ).not.toBe(
      obligationHash([{ code: 'A', severity: 'required', message: 'other' }])
    )
  })
  it('injects tool guidance once and stays silent while obligations are unchanged', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now * 1000)
    const client = fixture()
    const directory = await mkdtemp(join(tmpdir(), 'runtime-guidance-'))
    const binding = { executionId: 'exec_own', externalSessionId: 'native' }
    const cfg = { ...config, guidanceMode: 'canary' as const }
    const toolUse = {
      session_id: 'native',
      hook_event_name: 'PostToolUse',
      tool_name: 'Read',
    }
    try {
      const first = await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        toolUse,
        binding,
        directory
      )
      expect(JSON.stringify(first)).toContain('additionalContext')
      expect(
        await runtimeGuidanceHook(
          client,
          cfg,
          'codex-cli',
          toolUse,
          binding,
          directory
        )
      ).toEqual({})
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('injects again when tool obligations change', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now * 1000)
    const client = fixture()
    const directory = await mkdtemp(join(tmpdir(), 'runtime-guidance-'))
    const binding = { executionId: 'exec_own', externalSessionId: 'native' }
    const cfg = { ...config, guidanceMode: 'canary' as const }
    try {
      await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        {
          session_id: 'native',
          hook_event_name: 'PostToolUse',
          tool_name: 'Read',
        },
        binding,
        directory
      )
      vi.spyOn(client.delivery.runs, 'compactContext').mockResolvedValue({
        data: {
          ...context,
          taskCounts: {
            total: 0,
            pending: 0,
            inProgress: 0,
            blocked: 0,
            completed: 0,
            canceled: 0,
            skipped: 0,
            failed: 0,
          },
        },
        error: null,
      })
      const changed = await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        {
          session_id: 'native',
          hook_event_name: 'PostToolUse',
          tool_name: 'mcp__876_projects_issue_get',
        },
        binding,
        directory
      )
      expect(JSON.stringify(changed)).toContain('TASKS_MISSING')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('injects tool failures even when obligations are unchanged', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(now * 1000)
    const client = fixture()
    const directory = await mkdtemp(join(tmpdir(), 'runtime-guidance-'))
    const binding = { executionId: 'exec_own', externalSessionId: 'native' }
    const cfg = { ...config, guidanceMode: 'canary' as const }
    try {
      await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        {
          session_id: 'native',
          hook_event_name: 'PostToolUse',
          tool_name: 'Read',
        },
        binding,
        directory
      )
      const failure = await runtimeGuidanceHook(
        client,
        cfg,
        'codex-cli',
        {
          session_id: 'native',
          hook_event_name: 'PostToolUseFailure',
          tool_name: 'Read',
        },
        binding,
        directory
      )
      expect(JSON.stringify(failure)).toContain('does not complete work')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
