import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config'
import { CALLER_EXECUTION_ENV } from './authorization'
import { textOf } from './handlers.test-fixtures'
import { handleExecutionRuntimeStateGet } from './runtime-state-tools'

const config: Config = {
  apiUrl: 'https://projects.example.test',
  secretKey: 'test-secret',
  organizationId: 'org_1',
}

function executionFixture(overrides = {}) {
  return {
    object: 'projects.execution',
    id: 'agex_1',
    runId: 'imprun_1',
    role: 'implementer',
    harnessKey: 'muse-code',
    harnessSessionId: 'hses_1',
    status: 'running',
    ...overrides,
  }
}

function runFixture(overrides = {}) {
  return {
    object: 'projects.run',
    id: 'imprun_1',
    status: 'implementing',
    ...overrides,
  }
}

function sessionFixture(overrides = {}) {
  return {
    object: 'projects.harness-session',
    id: 'hses_1',
    projectId: 'project_1',
    harnessKey: 'muse-code',
    sourceRef: 'muse-code:native_1:agex_1',
    status: 'active',
    lastSeenAt: 100,
    metadata: null,
    ...overrides,
  }
}

function createClient(overrides: {
  execution?: unknown
  run?: unknown
  session?: unknown
  sessionError?: { code: string; message: string } | null
} = {}) {
  const client = {
    delivery: {
      executions: {
        retrieve: vi.fn(async () => ({
          data: overrides.execution ?? executionFixture(),
          error: null,
        })),
      },
      runs: {
        retrieve: vi.fn(async () => ({
          data: overrides.run ?? runFixture(),
          error: null,
        })),
      },
      sessions: {
        retrieve: vi.fn(async () =>
          overrides.sessionError
            ? { data: null, error: overrides.sessionError }
            : {
                data: overrides.session ?? sessionFixture(),
                error: null,
              }
        ),
      },
    },
  }
  return client as unknown as ProjectsOperatorClient
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('execution_runtime_state_get', () => {
  it('returns one execution lease, session, and run status without scope data', async () => {
    const now = Math.floor(Date.now() / 1000)
    const client = createClient({
      session: sessionFixture({
        lastSeenAt: now,
        metadata: { leaseObservedAt: now, leaseExecutionId: 'agex_1' },
      }),
    })

    const result = await handleExecutionRuntimeStateGet(client, config, {
      executionId: 'agex_1',
    })
    const payload = JSON.parse(textOf(result))

    expect(payload.execution).toMatchObject({
      id: 'agex_1',
      status: 'running',
      harnessSessionId: 'hses_1',
    })
    expect(payload.run).toEqual({ id: 'imprun_1', status: 'implementing' })
    expect(payload.session).toMatchObject({ id: 'hses_1', lastSeenAt: now })
    expect(payload.lease).toMatchObject({ state: 'live', observedAt: now })
    expect(payload.lease.expiresAt).toBeGreaterThan(now)
    expect(payload.presenceFailure).toBeNull()
    expect(payload.displayState.state).toBe('working')
    expect(payload.displayState.reasonCode).toBe('lease-live')
    expect(JSON.stringify(payload)).not.toContain('currentWork')
    expect(client.delivery.sessions.retrieve).toHaveBeenCalledWith(
      config.organizationId,
      'hses_1'
    )
  })

  it('defaults to the calling execution', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient()

    const result = await handleExecutionRuntimeStateGet(client, config, {})
    const payload = JSON.parse(textOf(result))

    expect(payload.execution.id).toBe('agex_1')
    expect(client.delivery.executions.retrieve).toHaveBeenCalledWith(
      config.organizationId,
      'agex_1'
    )
  })

  it('requires a caller identity when no execution is given', async () => {
    const client = createClient()

    const result = await handleExecutionRuntimeStateGet(client, config, {})

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('auth/missing-caller-identity')
  })

  it('refuses a worker inspecting another execution', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_other')
    const client = createClient()

    const result = await handleExecutionRuntimeStateGet(
      client,
      { ...config, profile: 'worker' },
      { executionId: 'agex_1' }
    )

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('auth/forbidden-capability')
  })

  it('reports offline lease when the execution has no session', async () => {
    const client = createClient({
      execution: executionFixture({ harnessSessionId: null }),
    })

    const result = await handleExecutionRuntimeStateGet(client, config, {
      executionId: 'agex_1',
    })
    const payload = JSON.parse(textOf(result))

    expect(payload.session).toBeNull()
    expect(payload.lease.state).toBe('offline')
    expect(payload.displayState.state).toBe('quiet')
    expect(payload.displayState.reasonCode).toBe('awaiting-session')
    expect(client.delivery.sessions.retrieve).not.toHaveBeenCalled()
  })

  it('surfaces the recorded presence failure', async () => {
    const client = createClient({
      session: sessionFixture({
        metadata: { presenceFailure: { code: 'lease-owned', at: 90 } },
      }),
    })

    const result = await handleExecutionRuntimeStateGet(client, config, {
      executionId: 'agex_1',
    })
    const payload = JSON.parse(textOf(result))

    expect(payload.lease.state).toBe('offline')
    expect(payload.presenceFailure).toEqual({ code: 'lease-owned', at: 90 })
  })

  it('passes session lookup errors through', async () => {
    const client = createClient({
      sessionError: { code: 'projects/not-found', message: 'gone' },
    })

    const result = await handleExecutionRuntimeStateGet(client, config, {
      executionId: 'agex_1',
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('projects/not-found')
  })
})
