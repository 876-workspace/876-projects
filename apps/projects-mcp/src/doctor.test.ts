import { describe, expect, it } from 'vitest'

import {
  formatDoctor,
  runDoctor as runDoctorImplementation,
  type DoctorDeps,
} from './doctor'

function runDoctor(deps: DoctorDeps) {
  return runDoctorImplementation({
    probeAuthorizationRoute: async () => 'projects/harness-session-not-found',
    ...deps,
  })
}

const configuredEnv = {
  API_876_SECRET_KEY: '876_sk_live_test_value_that_must_never_print',
  PROJECTS_ORGANIZATION_ID: 'org_test',
}

describe('runDoctor', () => {
  it('rejects a reachable API that lacks the authorization route', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '11.3.0',
      retrieveTenant: async () => ({ ok: true }),
      probeAuthorizationRoute: async () => 'projects/not-found',
    })
    expect(result.ready).toBe(false)
    expect(result.summary).toContain('deploy a compatible API build')
    expect(result.checks).toContainEqual({
      name: 'session authorization route',
      status: 'failed',
      detail: 'projects/not-found',
    })
  })
  it('reports ready when the tenant probe succeeds', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(true)
    expect(result.summary).toBe('ready (tracking-ready)')
    expect(result.checks.map((check) => check.name)).toContain('tenant')
    expect(
      result.checks.find((check) => check.name === 'capability')?.status
    ).toBe('tracking-ready')
  })

  it('skips presence when no execution identity is present', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(true)
    expect(result.checks).toContainEqual({
      name: 'presence',
      status: 'skipped',
      detail: 'no execution identity in environment',
    })
  })

  it('passes presence for coherent supplied execution lineage', async () => {
    const result = await runDoctor({
      env: {
        ...configuredEnv,
        PROJECTS_EXECUTION_ID: 'agex_1',
        PROJECTS_HARNESS_SESSION_ID: 'hses_1',
      },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(true)
    expect(
      result.checks.find((check) => check.name === 'presence')?.status
    ).toBe('ok')
  })

  it('passes presence for a complete process registration pair', async () => {
    const result = await runDoctor({
      env: {
        ...configuredEnv,
        PROJECTS_RUN_ID: 'imprun_1',
        PROJECTS_HARNESS_KEY: 'codex',
      },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(true)
    expect(
      result.checks.find((check) => check.name === 'presence')?.status
    ).toBe('ok')
  })

  it('fails presence for half-supplied execution lineage', async () => {
    const result = await runDoctor({
      env: { ...configuredEnv, PROJECTS_EXECUTION_ID: 'agex_1' },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(false)
    expect(result.summary).toContain('presence identity is incoherent')
    expect(result.checks).toContainEqual({
      name: 'presence',
      status: 'failed',
      detail: 'PROJECTS_HARNESS_SESSION_ID is missing',
    })
  })

  it('fails presence for a half-supplied registration pair', async () => {
    const result = await runDoctor({
      env: { ...configuredEnv, PROJECTS_RUN_ID: 'imprun_1' },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(false)
    expect(result.checks).toContainEqual({
      name: 'presence',
      status: 'failed',
      detail: 'PROJECTS_HARNESS_KEY is missing',
    })
  })

  it('reports connected-read-only for a reader profile', async () => {
    const result = await runDoctor({
      env: { ...configuredEnv, PROJECTS_MCP_PROFILE: 'reader' },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(false)
    expect(result.summary).toContain('connected-read-only')
    expect(
      result.checks.find((check) => check.name === 'capability')?.status
    ).toBe('connected-read-only')
  })

  it('reports connected-read-only when write scope is missing', async () => {
    const result = await runDoctor({
      env: { ...configuredEnv, PROJECTS_SCOPES: 'projects:read' },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(false)
    expect(
      result.checks.find((check) => check.name === 'capability')?.status
    ).toBe('connected-read-only')
    expect(
      result.checks.find((check) => check.name === 'write scope')?.status
    ).toBe('failed')
  })

  it('reports connected-worker for a worker profile with write scope', async () => {
    const result = await runDoctor({
      env: { ...configuredEnv, PROJECTS_MCP_PROFILE: 'worker' },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(false)
    expect(result.summary).toContain('connected-worker')
  })

  it('reports missing credentials without printing values', async () => {
    const result = await runDoctor({
      env: {},
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(false)
    const output = formatDoctor(result)
    expect(output).toContain('missing')
    expect(output).not.toContain('876_sk_')
  })

  it('never prints a configured secret in formatted output', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    const output = formatDoctor(result)
    expect(output).toContain('configured')
    expect(output).not.toContain('876_sk_live_test_value_that_must_never_print')
    expect(output).not.toContain('org_test')
  })

  it('classifies auth failures as token-exchange failures', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({
        ok: false,
        code: 'service-auth/unauthorized',
        tenantMissing: false,
        authFailed: true,
      }),
    })

    expect(result.ready).toBe(false)
    expect(result.summary).toContain('token exchange')
    expect(result.checks.find((check) => check.name === 'tenant')?.status).toBe(
      'skipped'
    )
  })

  it('distinguishes a missing tenant from an unreachable API', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({
        ok: false,
        code: 'projects/tenant-not-found',
        tenantMissing: true,
        authFailed: false,
      }),
    })

    expect(result.ready).toBe(false)
    expect(
      result.checks.find((check) => check.name === 'Projects API')?.status
    ).toBe('ok')
    expect(result.checks.find((check) => check.name === 'tenant')?.status).toBe(
      'failed'
    )
  })
})
