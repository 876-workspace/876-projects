import { describe, expect, it } from 'vitest'

import {
  buildChildEnv,
  CHILD_SCOPED_VARS,
  resumeEnv,
  USAGE_TELEMETRY_ENV,
} from './child-env.js'

describe('buildChildEnv', () => {
  it('removes every inherited execution identity and grant in degraded mode', () => {
    const inherited = Object.fromEntries(
      CHILD_SCOPED_VARS.map((key) => [key, 'parent'])
    )
    expect(buildChildEnv({ ...inherited, PATH: '/bin' }, {})).toEqual({
      env: { PATH: '/bin' },
      error: null,
    })
    for (const key of CHILD_SCOPED_VARS)
      expect(buildChildEnv({}, {}, { [key]: 'parent' }).error).toContain(
        `reserved ${key}`
      )
  })
  it('strips orchestrator secrets and stale child vars, injects fresh ones', () => {
    const { env, error } = buildChildEnv(
      {
        PATH: '/bin',
        API_876_SECRET_KEY: 'orchestrator-secret',
        PROJECTS_INTERNAL_KEY: 'internal-secret',
        PROJECTS_DELEGATION_TOKEN: 'stale-token',
        PROJECTS_EXECUTION_ID: 'agex_parent',
        PROJECTS_API_URL: 'https://projects.example',
      },
      {
        PROJECTS_DELEGATION_TOKEN: 'pjdt_fresh',
        PROJECTS_EXECUTION_ID: 'agex_child',
      },
      { WORKER_VAR: '1' }
    )
    expect(error).toBeNull()
    expect(env.API_876_SECRET_KEY).toBeUndefined()
    expect(env.PROJECTS_INTERNAL_KEY).toBeUndefined()
    expect(env.PROJECTS_DELEGATION_TOKEN).toBe('pjdt_fresh')
    expect(env.PROJECTS_EXECUTION_ID).toBe('agex_child')
    expect(env.PROJECTS_API_URL).toBe('https://projects.example')
    expect(env.WORKER_VAR).toBe('1')
  })

  it('rejects extra overrides of reserved keys', () => {
    const { error } = buildChildEnv(
      { PATH: '/bin' },
      {},
      {
        PROJECTS_DELEGATION_TOKEN: 'smuggled',
      }
    )
    expect(error).toContain('reserved PROJECTS_DELEGATION_TOKEN')
  })

  it('never inherits orchestrator telemetry endpoints or observer grants', () => {
    const { env, error } = buildChildEnv(
      {
        PATH: '/bin',
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://orchestrator/otlp',
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://orchestrator/otlp',
        OTEL_EXPORTER_OTLP_HEADERS: 'authorization=Bearer parent',
        PROJECTS_OBSERVER_CREDENTIAL: 'stale-credential',
        PROJECTS_OBSERVER_ID: 'stale-observer',
      },
      {
        PROJECTS_OBSERVER_CREDENTIAL: 'pjrt_fresh',
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://projects/otlp',
      }
    )
    expect(error).toBeNull()
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBe('https://projects/otlp')
    expect(env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBeUndefined()
    expect(env.OTEL_EXPORTER_OTLP_HEADERS).toBeUndefined()
    expect(env.PROJECTS_OBSERVER_CREDENTIAL).toBe('pjrt_fresh')
    expect(env.PROJECTS_OBSERVER_ID).toBeUndefined()
  })

  it('drops the telemetry of the launch around it, and keeps the setup of the person', () => {
    const inherited = {
      PATH: '/bin',
      CLAUDE_CODE_ENABLE_TELEMETRY: '1',
      OTEL_LOGS_EXPORTER: 'otlp',
    }
    const ofLaunch = { ...inherited, [USAGE_TELEMETRY_ENV]: '1' }
    expect(buildChildEnv(ofLaunch, {}).env).toEqual({ PATH: '/bin' })
    expect(resumeEnv(ofLaunch, null)).toEqual({ PATH: '/bin' })
    expect(buildChildEnv(inherited, {}).env).toEqual(inherited)
  })

  it('allows --env to override managed telemetry vars for diagnostics', () => {
    const { env, error } = buildChildEnv(
      { PATH: '/bin' },
      { OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://projects/otlp' },
      { OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'http://localhost:4318/v1/logs' }
    )
    expect(error).toBeNull()
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBe(
      'http://localhost:4318/v1/logs'
    )
  })

  it('strips parent OTEL_* and observer grants when injection omits them', () => {
    const { env, error } = buildChildEnv(
      {
        PATH: '/bin',
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://orchestrator/otlp',
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://orchestrator/otlp',
        OTEL_EXPORTER_OTLP_HEADERS: 'authorization=Bearer parent',
        PROJECTS_OBSERVER_CREDENTIAL: 'stale-credential',
        PROJECTS_OBSERVER_ID: 'stale-observer',
        PROJECTS_EXTERNAL_SESSION_ID: 'stale-session',
      },
      {
        PROJECTS_EXECUTION_ID: 'exec_1',
        PROJECTS_DELEGATION_TOKEN: 'tok_1',
      }
    )
    expect(error).toBeNull()
    expect(env.PROJECTS_OBSERVER_CREDENTIAL).toBeUndefined()
    expect(env.PROJECTS_OBSERVER_ID).toBeUndefined()
    expect(env.PROJECTS_EXTERNAL_SESSION_ID).toBeUndefined()
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBeUndefined()
    expect(env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBeUndefined()
    expect(env.OTEL_EXPORTER_OTLP_HEADERS).toBeUndefined()
  })

  it('strips orchestrator parent session and parent execution env vars so workers bind only to their own execution', () => {
    const { env, error } = buildChildEnv(
      {
        PATH: '/bin',
        PROJECTS_PARENT_SESSION: 'claude-code:31fc5ee3-orch',
        PROJECTS_PARENT_EXECUTION_ID: 'agex_orch',
      },
      {
        PROJECTS_EXECUTION_ID: 'agex_worker',
        PROJECTS_DELEGATION_TOKEN: 'pjdt_worker',
      }
    )
    expect(error).toBeNull()
    expect(env.PROJECTS_EXECUTION_ID).toBe('agex_worker')
    expect(env.PROJECTS_PARENT_SESSION).toBeUndefined()
    expect(env.PROJECTS_PARENT_EXECUTION_ID).toBeUndefined()
    expect(
      buildChildEnv({}, {}, { PROJECTS_PARENT_SESSION: 'claude-code:smuggled' })
        .error
    ).toContain('reserved PROJECTS_PARENT_SESSION')
  })
})
