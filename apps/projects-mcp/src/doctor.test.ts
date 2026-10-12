import { describe, expect, it } from 'vitest'

import { formatDoctor, runDoctor } from './doctor'

const configuredEnv = {
  API_876_SECRET_KEY: '876_sk_live_test_value_that_must_never_print',
  PROJECTS_ORGANIZATION_ID: 'org_test',
}

describe('runDoctor', () => {
  it('reports ready when the tenant probe succeeds', async () => {
    const result = await runDoctor({
      env: configuredEnv,
      pnpmVersion: async () => '10.0.0',
      retrieveTenant: async () => ({ ok: true }),
    })

    expect(result.ready).toBe(true)
    expect(result.summary).toBe('ready')
    expect(result.checks.map((check) => check.name)).toContain('tenant')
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
