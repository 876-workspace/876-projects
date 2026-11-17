import { describe, expect, it } from 'vitest'

import {
  formatDoctor,
  runDoctor as runDoctorImplementation,
  type DoctorDeps,
} from './doctor.js'

function runDoctor(deps: DoctorDeps) {
  return runDoctorImplementation({
    probeAuthorizationRoute: async () => 'projects/harness-session-not-found',
    fetchMinClientVersion: async () => null,
    ...deps,
  })
}

const configuredEnv = {
  API_876_SECRET_KEY: '876_sk_live_test_value_that_must_never_print',
  PROJECTS_ORGANIZATION_ID: 'org_test',
}

describe('runDoctor', () => {
  it('reports build provenance and currency without changing readiness', async () => {
    const info = {
      package: 'mcp' as const,
      commit: '06e5664dedc1c0c9cbe33e4c79038591afcf69f8',
      dirty: false,
      sourceHash: '1a3cfb4661c828d91373ba091761a982016baa9b',
      builtAt: '2026-11-08T19:20:00.000Z',
    }
    for (const status of ['current', 'stale'] as const) {
      const result = await runDoctor({
        env: configuredEnv,
        pnpmVersion: async () => '10.0.0',
        retrieveTenant: async () => ({ ok: true }),
        fetchOriginMainRevision: async () => null,
        buildCurrency: () => ({ status, info }),
      })
      const check = result.checks.find((c) => c.name === 'build provenance')
      expect(check?.status).toBe(status)
      expect(check?.detail).toContain('commit 06e5664')
      expect(check?.detail?.includes('agent-tools:build')).toBe(
        status === 'stale'
      )
      expect(result.ready).toBe(true)
    }
  })
  it('flags a stale MCP build when the API requires a newer version', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
      fetchMinClientVersion: async () => '99.0.0',
    })
    expect(result.ready).toBe(false)
    expect(result.summary).toContain('stale MCP build')
    expect(result.summary).toContain('agent-tools:build')
    expect(result.checks.find((c) => c.name === 'mcp build')?.detail).toContain(
      'revision'
    )
    expect(
      result.checks.find((c) => c.name === 'client compatibility')?.detail
    ).toContain('minimum 99.0.0')
  })
  it('flags a stale MCP build when built revision differs from origin/main', async () => {
    const result = await runDoctor({
      env: { ...configuredEnv, PROJECTS_MCP_BUILD_REVISION: 'cec0cb44' },
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
      fetchOriginMainRevision: async () => 'eb5f9fa1',
    })
    expect(result.ready).toBe(false)
    expect(result.summary).toContain('stale MCP build')
    expect(result.summary).toContain('cec0cb44')
    expect(result.summary).toContain('eb5f9fa1')
    expect(result.checks.find((c) => c.name === 'mcp build')?.status).toBe(
      'failed'
    )
  })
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

  it('reports the six-tool surface against its budget', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    const check = result.checks.find((c) => c.name === 'tools')
    expect(check?.status).toBe('ok')
    expect(check?.detail).toMatch(/^6 \(budget 8,000 chars; current [\d,]+\)$/)
    expect(formatDoctor(result)).toMatch(
      /tools \.+ ok \(6 \(budget 8,000 chars; current [\d,]+\)\)/
    )
  })

  it('fails the tools check when the surface is over budget', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
      toolSurface: async () => ({
        toolCount: 6,
        definitionChars: 9_000,
        outputSchemaChars: 0,
      }),
    })

    expect(result.checks.find((c) => c.name === 'tools')).toEqual({
      name: 'tools',
      status: 'failed',
      detail: '6 (budget 8,000 chars; current 9,000)',
    })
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
