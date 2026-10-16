import { describe, expect, it } from 'vitest'
import { activeDeliveryWorkSchema } from '@876/projects/contracts'
import type { AdmissionVerdict } from '@876/projects/admission'
import { attachRuntimeDimensions } from '../delivery.runtime-dimensions.js'

function workItem(overrides: Record<string, unknown> = {}) {
  return activeDeliveryWorkSchema.parse({
    object: 'projects.active-delivery-work',
    project: { id: 'prj_1', key: 'PROJ', name: '876 Projects' },
    issue: {
      id: 'iss_1',
      identifier: 'PROJ-1',
      title: 'Work',
      summary: null,
      status: 'in-progress',
      assigneeUserId: null,
    },
    run: {
      id: 'run_1',
      number: 1,
      title: 'Work',
      status: 'implementing',
      strategy: 'direct',
      startedAt: 800,
    },
    currentStep: null,
    orchestrator: null,
    activeExecutions: [
      {
        id: 'exec_1',
        role: 'implementer',
        status: 'running',
        modelKey: null,
        rawModelIdentifier: 'muse-spark',
        harnessKey: 'muse-code',
        routeKey: null,
        startedAt: 810,
        lastActivityAt: 900,
        reportStatus: null,
        harnessSessionId: 'hses_1',
      },
    ],
    branch: null,
    latestActivity: { type: 'task.status-changed', at: 900 },
    meaningfulActivityAt: 900,
    blocked: false,
    ...overrides,
  })
}

function deps(options: {
  verdicts?: Record<string, AdmissionVerdict>
  links?: Record<string, { fresh: number; stale: number }>
  origins?: Record<string, { native: boolean; projects: boolean }>
}) {
  return {
    deriveAdmission: async (_tenant: string, executionId: string) => {
      const verdict = options.verdicts?.[executionId]
      return verdict
        ? { data: { ...verdict, executionId }, error: null as unknown }
        : { data: null, error: { code: 'missing' } as unknown }
    },
    fetchTodoBatch: async () => ({
      linksBySession: new Map(Object.entries(options.links ?? {})),
      originsByExecution: new Map(Object.entries(options.origins ?? {})),
    }),
  }
}

const ADMITTED: AdmissionVerdict = {
  state: 'admitted',
  reasonCode: null,
  level: 'L1',
}

describe('attachRuntimeDimensions', () => {
  it('attaches verdict and native todo source to running executions', async () => {
    const items = await attachRuntimeDimensions(
      'tenant_1',
      [workItem()],
      1000,
      {
        ...deps({
          verdicts: { exec_1: ADMITTED },
          links: { hses_1: { fresh: 2, stale: 0 } },
          origins: { exec_1: { native: true, projects: false } },
        }),
      }
    )
    expect(items[0]?.activeExecutions[0]?.runtime).toEqual({
      admission: 'admitted',
      admissionReason: null,
      todoSource: 'native',
      enforcement: 'L1',
    })
  })

  it('maps degraded, fallback, and unavailable todo sources', async () => {
    const stale = await attachRuntimeDimensions(
      'tenant_1',
      [workItem()],
      1000,
      deps({
        verdicts: { exec_1: ADMITTED },
        links: { hses_1: { fresh: 1, stale: 1 } },
      })
    )
    expect(stale[0]?.activeExecutions[0]?.runtime?.todoSource).toBe('degraded')

    const fallback = await attachRuntimeDimensions(
      'tenant_1',
      [workItem()],
      1000,
      deps({
        verdicts: { exec_1: ADMITTED },
        origins: { exec_1: { native: false, projects: true } },
      })
    )
    expect(fallback[0]?.activeExecutions[0]?.runtime?.todoSource).toBe(
      'projects-fallback'
    )

    const empty = await attachRuntimeDimensions(
      'tenant_1',
      [workItem()],
      1000,
      deps({ verdicts: { exec_1: ADMITTED } })
    )
    expect(empty[0]?.activeExecutions[0]?.runtime?.todoSource).toBe(
      'unavailable'
    )
  })

  it('keeps task origins per execution instead of borrowing from the issue', async () => {
    const item = workItem({
      activeExecutions: [
        {
          id: 'exec_1',
          role: 'implementer',
          status: 'running',
          modelKey: null,
          rawModelIdentifier: 'muse-spark',
          harnessKey: 'muse-code',
          routeKey: null,
          startedAt: 800,
          lastActivityAt: 900,
          reportStatus: null,
          harnessSessionId: 'hses_1',
        },
        {
          id: 'exec_2',
          role: 'implementer',
          status: 'running',
          modelKey: null,
          rawModelIdentifier: 'gpt-6',
          harnessKey: 'codex',
          routeKey: null,
          startedAt: 810,
          lastActivityAt: 900,
          reportStatus: null,
          harnessSessionId: 'hses_2',
        },
      ],
    })
    const items = await attachRuntimeDimensions(
      'tenant_1',
      [item],
      1000,
      deps({
        verdicts: { exec_1: ADMITTED, exec_2: ADMITTED },
        origins: { exec_1: { native: false, projects: true } },
      })
    )
    expect(items[0]?.activeExecutions[0]?.runtime?.todoSource).toBe(
      'projects-fallback'
    )
    expect(items[0]?.activeExecutions[1]?.runtime?.todoSource).toBe(
      'unavailable'
    )
  })

  it('leaves executions untouched when admission fails', async () => {
    const items = await attachRuntimeDimensions(
      'tenant_1',
      [workItem()],
      1000,
      deps({})
    )
    expect(items[0]?.activeExecutions[0]).not.toHaveProperty('runtime')
  })

  it('enriches the orchestrator and preserves semantic fields', async () => {
    const item = workItem({
      orchestrator: {
        id: 'exec_root',
        role: 'orchestrator',
        status: 'running',
        modelKey: null,
        rawModelIdentifier: 'muse-spark',
        harnessKey: 'muse-code',
        routeKey: null,
        startedAt: 800,
        lastActivityAt: 900,
        reportStatus: null,
        harnessSessionId: 'hses_root',
      },
    })
    const items = await attachRuntimeDimensions('tenant_1', [item], 1000, {
      ...deps({
        verdicts: {
          exec_1: ADMITTED,
          exec_root: {
            state: 'repair_required',
            reasonCode: 'observer-not-attached',
            level: 'L1',
          },
        },
      }),
    })
    expect(items[0]?.orchestrator?.runtime).toEqual({
      admission: 'repair_required',
      admissionReason: 'observer-not-attached',
      todoSource: 'unavailable',
      enforcement: 'L1',
    })
    // Semantic lifecycle untouched.
    expect(items[0]?.run?.status).toBe('implementing')
    expect(items[0]?.orchestrator?.status).toBe('running')
  })

  it('survives batch and per-execution throws without blanking the view', async () => {
    const throwingBatch = {
      deriveAdmission: deps({}).deriveAdmission,
      fetchTodoBatch: async () => {
        throw new Error('db down')
      },
    }
    const items = await attachRuntimeDimensions(
      'tenant_1',
      [workItem()],
      1000,
      throwingBatch
    )
    expect(items[0]?.activeExecutions[0]).not.toHaveProperty('runtime')

    const throwingDerive = {
      deriveAdmission: async () => {
        throw new Error('admission down')
      },
      fetchTodoBatch: async () => ({
        linksBySession: new Map(),
        originsByExecution: new Map(),
      }),
    }
    const partial = await attachRuntimeDimensions(
      'tenant_1',
      [workItem()],
      1000,
      throwingDerive
    )
    expect(partial[0]?.activeExecutions[0]).not.toHaveProperty('runtime')
  })

  it('returns empty pages unchanged without calling deps', async () => {
    let calls = 0
    const counting = {
      deriveAdmission: async () => {
        calls += 1
        return { data: null, error: { code: 'x' } as unknown }
      },
      fetchTodoBatch: async () => {
        calls += 1
        return {
          linksBySession: new Map(),
          originsByExecution: new Map(),
        }
      },
    }
    const items = await attachRuntimeDimensions('tenant_1', [], 1000, counting)
    expect(items).toEqual([])
    expect(calls).toBe(0)
  })
})
