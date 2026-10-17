import { describe, expect, it } from 'vitest'

import {
  compactRunContextSchema,
  executionSchema,
  harnessSessionSchema,
} from '../contracts'
import { projectRuntimeGuidance } from './runtime'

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

// Active session with no lease: legacy guidance must demand one.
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
  metadata: {},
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

function codes(snapshot: ReturnType<typeof projectRuntimeGuidance>): string[] {
  return snapshot.obligations.map((item) => item.code)
}

describe('projectRuntimeGuidance presence obligations', () => {
  it('demands establish-verify-repair for explicit legacy mode', () => {
    const snapshot = projectRuntimeGuidance(
      execution,
      context,
      session,
      'startup',
      now,
      {
        observerOwned: false,
        observerHealth: null,
      }
    )
    expect(codes(snapshot)).toContain('PRESENCE_MISSING')
    expect(codes(snapshot)).toContain('PRESENCE_VERIFY_DUE')
  })
  it('demands establish-verify-repair when runtime ownership is unknown', () => {
    const snapshot = projectRuntimeGuidance(
      execution,
      context,
      session,
      'startup',
      now
    )
    expect(codes(snapshot)).toContain('PRESENCE_MISSING')
    expect(codes(snapshot)).toContain('PRESENCE_VERIFY_DUE')
    const missing = snapshot.obligations.find(
      (item) => item.code === 'PRESENCE_MISSING'
    )
    expect(missing?.message).toContain('before continuing work')
    expect(missing?.severity).toBe('required')
  })
  it('demands repair for any lapsed legacy lease without a grace window', () => {
    const leased = (leaseObservedAt: number) =>
      harnessSessionSchema.parse({
        ...session,
        metadata: {
          leaseExecutionId: execution.id,
          leaseObservedAt,
        },
      })
    const live = projectRuntimeGuidance(
      execution,
      context,
      leased(now - 10),
      'tool',
      now
    )
    expect(live.presence.state).toBe('live')
    expect(codes(live)).not.toContain('PRESENCE_MISSING')
    for (const leaseObservedAt of [now - 100, now - 400]) {
      const lapsed = projectRuntimeGuidance(
        execution,
        context,
        leased(leaseObservedAt),
        'tool',
        now
      )
      expect(lapsed.presence.state).toBe('recent')
      expect(codes(lapsed)).toContain('PRESENCE_MISSING')
    }
  })

  it('stays silent for a healthy observer-owned execution', () => {
    for (const boundary of [
      'tool',
      'startup',
      'resume',
      'compact',
      'handoff',
      'stop',
    ] as const) {
      const snapshot = projectRuntimeGuidance(
        execution,
        context,
        session,
        boundary,
        now,
        { observerOwned: true, observerHealth: 'healthy' }
      )
      expect(codes(snapshot)).not.toContain('PRESENCE_MISSING')
      expect(codes(snapshot)).not.toContain('PRESENCE_VERIFY_DUE')
      expect(codes(snapshot)).not.toContain('TELEMETRY_DEGRADED')
    }
  })

  it('advises once about degraded telemetry at disclosure boundaries', () => {
    for (const boundary of [
      'startup',
      'resume',
      'compact',
      'handoff',
      'stop',
    ] as const) {
      const snapshot = projectRuntimeGuidance(
        execution,
        context,
        session,
        boundary,
        now,
        { observerOwned: true, observerHealth: 'blind' }
      )
      const degraded = snapshot.obligations.filter(
        (item) => item.code === 'TELEMETRY_DEGRADED'
      )
      expect(degraded).toHaveLength(1)
      expect(degraded[0]?.severity).toBe('important')
      expect(degraded[0]?.message).toContain(
        'verify observer recovery before continuing work'
      )
      expect(degraded[0]?.actionTool).toBe('observer_status_get')
      expect(codes(snapshot)).not.toContain('PRESENCE_MISSING')
    }
  })

  it('does not nag about degraded telemetry on the tool boundary', () => {
    const snapshot = projectRuntimeGuidance(
      execution,
      context,
      session,
      'tool',
      now,
      { observerOwned: true, observerHealth: 'lost' }
    )
    expect(codes(snapshot)).not.toContain('TELEMETRY_DEGRADED')
    expect(codes(snapshot)).not.toContain('PRESENCE_MISSING')
  })

  it('keeps semantic obligations for observer-owned executions', () => {
    const snapshot = projectRuntimeGuidance(
      execution,
      { ...context, taskCounts: { ...context.taskCounts, total: 0 } },
      session,
      'tool',
      now,
      { observerOwned: true, observerHealth: 'healthy' }
    )
    expect(codes(snapshot)).toContain('TASKS_MISSING')
  })
})

describe('projectRuntimeGuidance Docs obligations', () => {
  const healthy = { observerOwned: true, observerHealth: 'healthy' } as const
  const withDocs = (
    state: 'missing' | 'pending' | 'satisfied',
    reason?: string
  ) => ({
    ...context,
    trackingHealth: {
      ...context.trackingHealth,
      requirements: [
        {
          kind: 'documentation' as const,
          state,
          ...(reason === undefined ? {} : { reason }),
        },
      ],
    },
  })

  it('nudges once at startup for implementing runs without blocking Docs state', () => {
    const snapshot = projectRuntimeGuidance(
      execution,
      context,
      session,
      'startup',
      now,
      healthy
    )
    const due = snapshot.obligations.filter(
      (item) => item.code === 'DOCS_CONTEXT_DUE'
    )
    expect(due).toHaveLength(1)
    expect(due[0]?.severity).toBe('info')
    expect(due[0]?.actionTool).toBe('docs_context')
    const tool = projectRuntimeGuidance(
      execution,
      context,
      session,
      'tool',
      now,
      healthy
    )
    expect(codes(tool)).not.toContain('DOCS_CONTEXT_DUE')
  })

  it('escalates failing Docs health at every boundary', () => {
    for (const boundary of ['tool', 'startup', 'handoff'] as const) {
      const snapshot = projectRuntimeGuidance(
        execution,
        withDocs('missing', 'Docs obligations are unresolved'),
        session,
        boundary,
        now,
        healthy
      )
      const failing = snapshot.obligations.filter(
        (item) => item.code === 'DOCS_HEALTH_FAILING'
      )
      expect(failing).toHaveLength(1)
      expect(failing[0]?.severity).toBe('required')
      expect(failing[0]?.message).toContain('Docs obligations are unresolved')
      expect(failing[0]?.actionTool).toBe('docs_context')
      expect(codes(snapshot)).not.toContain('DOCS_CONTEXT_DUE')
      expect(codes(snapshot)).not.toContain('DOCS_UNRESOLVED')
      expect(snapshot.docs).toEqual({
        requirement: 'missing',
        reason: 'Docs obligations are unresolved',
      })
    }
  })

  it('flags unresolved Docs only at handoff audits', () => {
    const handoff = projectRuntimeGuidance(
      execution,
      withDocs('pending', 'Docs debt is open on this Run'),
      session,
      'handoff',
      now,
      healthy
    )
    const unresolved = handoff.obligations.filter(
      (item) => item.code === 'DOCS_UNRESOLVED'
    )
    expect(unresolved).toHaveLength(1)
    expect(unresolved[0]?.severity).toBe('important')
    expect(unresolved[0]?.actionTool).toBe('development_reconcile')
    const tool = projectRuntimeGuidance(
      execution,
      withDocs('pending', 'Docs debt is open on this Run'),
      session,
      'tool',
      now,
      healthy
    )
    expect(codes(tool)).not.toContain('DOCS_UNRESOLVED')
  })

  it('stays silent when Docs are satisfied', () => {
    const snapshot = projectRuntimeGuidance(
      execution,
      withDocs('satisfied'),
      session,
      'handoff',
      now,
      healthy
    )
    expect(codes(snapshot)).not.toContain('DOCS_HEALTH_FAILING')
    expect(codes(snapshot)).not.toContain('DOCS_UNRESOLVED')
    expect(snapshot.docs.requirement).toBe('satisfied')
  })
})
