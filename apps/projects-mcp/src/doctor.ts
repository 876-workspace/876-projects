import { execFile } from 'node:child_process'

import { create876ProjectsOperatorClient } from '@876/projects/operator'
import { createServiceCredential } from '@876/core/service-auth/client'

import { ConfigError, hasWriteScope, validateConfig } from './config.js'

export type DoctorStatus =
  | 'ok'
  | 'configured'
  | 'missing'
  | 'failed'
  | 'skipped'
  | 'tracking-ready'
  | 'connected-worker'
  | 'connected-read-only'

/**
 * What this MCP configuration can actually do. A reachable tenant is not
 * enough for implementation tracking: establishing Project/Issue/Run/
 * Execution lineage needs write scope plus a profile that exposes the intake
 * tools (full or orchestrator). Worker profiles can only continue delegated
 * briefs; reader profiles and missing write scope are read-only.
 */
export type DoctorCapability =
  'tracking-ready' | 'connected-worker' | 'connected-read-only'

export type DoctorCheck = {
  name: string
  status: DoctorStatus
  detail?: string
}

export type DoctorResult = {
  checks: DoctorCheck[]
  ready: boolean
  summary: string
}

export type DoctorDeps = {
  env: Record<string, string | undefined>
  probeAuthorizationRoute?: () => Promise<string | null>
  pnpmVersion?: () => Promise<string | null>
  retrieveTenant?: (
    apiUrl: string,
    organizationId: string
  ) => Promise<
    | { ok: true }
    | {
        ok: false
        code: string
        tenantMissing: boolean
        authFailed: boolean
      }
  >
}

function defaultPnpmVersion(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('pnpm', ['--version'], { timeout: 10000 }, (error, stdout) => {
      if (error) resolve(null)
      else resolve(stdout.trim() || null)
    })
  })
}

type TenantProbe =
  | { ok: true }
  | {
      ok: false
      code: string
      tenantMissing: boolean
      authFailed: boolean
    }

async function defaultRetrieveTenant(
  apiUrl: string,
  organizationId: string,
  secretKey: string
): Promise<TenantProbe> {
  const client = create876ProjectsOperatorClient({
    baseUrl: apiUrl,
    credential: createServiceCredential({
      secretKey,
      apiUrl: process.env.API_URL,
    }),
  })
  const result = await client.tenants.retrieve(organizationId, {
    signal: AbortSignal.timeout(15000),
  })
  if (result.error === null && result.data) return { ok: true }
  const code = result.error?.code ?? 'projects/doctor-request-failed'
  const normalized = code.toLowerCase()
  return {
    ok: false,
    code,
    tenantMissing: normalized.includes('tenant'),
    authFailed:
      normalized.includes('service-auth') ||
      normalized.includes('unauthorized') ||
      normalized.includes('unauthenticated') ||
      normalized.includes('forbidden') ||
      normalized.includes('not-configured'),
  }
}

function isSecretConfigured(env: Record<string, string | undefined>): boolean {
  return Boolean(
    env.API_876_SECRET_KEY?.trim() || env.PROJECTS_INTERNAL_KEY?.trim()
  )
}

/**
 * Presence viability from environment identity alone: the wrapper can only
 * establish observation for a coherent mode (supplied execution lineage or
 * a complete registration pair). Half-supplied identity fails closed here
 * instead of reaching the wrapper as an unverifiable lineage. Live lease
 * liveness itself is verified at runtime, not by doctor.
 */
function presenceReadiness(
  env: Record<string, string | undefined>
): DoctorCheck {
  const executionId = env.PROJECTS_EXECUTION_ID?.trim()
  const sessionId = env.PROJECTS_HARNESS_SESSION_ID?.trim()
  const runId = env.PROJECTS_RUN_ID?.trim()
  const harnessKey = env.PROJECTS_HARNESS_KEY?.trim()
  if (!executionId && !sessionId && !runId && !harnessKey)
    return {
      name: 'presence',
      status: 'skipped',
      detail: 'no execution identity in environment',
    }
  if (Boolean(executionId) !== Boolean(sessionId))
    return {
      name: 'presence',
      status: 'failed',
      detail: executionId
        ? 'PROJECTS_HARNESS_SESSION_ID is missing'
        : 'PROJECTS_EXECUTION_ID is missing',
    }
  if (!executionId && (!runId || !harnessKey))
    return {
      name: 'presence',
      status: 'failed',
      detail: !runId
        ? 'PROJECTS_RUN_ID is missing'
        : 'PROJECTS_HARNESS_KEY is missing',
    }
  return {
    name: 'presence',
    status: 'ok',
    detail: executionId ? 'supplied execution lineage' : 'process registration',
  }
}

/**
 * Non-secret diagnostics for the Projects MCP server. Reports present/missing
 * for every credential and classifies remote failures without ever printing
 * keys, tokens, headers, or payloads.
 */
export async function runDoctor(deps: DoctorDeps): Promise<DoctorResult> {
  const checks: DoctorCheck[] = []
  const pnpmVersion = deps.pnpmVersion ?? defaultPnpmVersion

  checks.push({ name: 'package', status: 'ok' })

  const pnpm = await pnpmVersion().catch(() => null)
  checks.push({
    name: 'pnpm',
    status: pnpm ? 'ok' : 'missing',
    ...(pnpm ? { detail: pnpm } : {}),
  })

  try {
    await import('./server.js')
    checks.push({ name: 'server module', status: 'ok' })
  } catch {
    checks.push({ name: 'server module', status: 'failed' })
  }

  checks.push({
    name: 'API_876_SECRET_KEY',
    status: isSecretConfigured(deps.env) ? 'configured' : 'missing',
  })
  checks.push({
    name: 'PROJECTS_ORGANIZATION_ID',
    status: deps.env.PROJECTS_ORGANIZATION_ID?.trim()
      ? 'configured'
      : 'missing',
  })

  let config
  try {
    config = validateConfig(deps.env)
  } catch (error) {
    const variable = error instanceof ConfigError ? error.variable : 'config'
    checks.push({
      name: 'config',
      status: 'failed',
      detail: variable,
    })
    return {
      checks,
      ready: false,
      summary: `not ready: ${variable} is missing or invalid`,
    }
  }
  checks.push({ name: 'config', status: 'ok' })

  const presence = presenceReadiness(deps.env)
  checks.push(presence)
  if (presence.status === 'failed')
    return {
      checks,
      ready: false,
      summary: `not ready: presence identity is incoherent (${presence.detail})`,
    }

  const retrieveTenant =
    deps.retrieveTenant ??
    ((apiUrl: string, organizationId: string) =>
      defaultRetrieveTenant(apiUrl, organizationId, config.secretKey))

  try {
    const remote = await retrieveTenant(config.apiUrl, config.organizationId)
    if (remote.ok) {
      checks.push({ name: 'token exchange', status: 'ok' })
      checks.push({ name: 'Projects API', status: 'ok' })
      checks.push({ name: 'tenant', status: 'ok' })

      const probeAuthorizationRoute =
        deps.probeAuthorizationRoute ??
        (async () => {
          const client = create876ProjectsOperatorClient({
            baseUrl: config.apiUrl,
            credential: createServiceCredential({
              secretKey: config.secretKey,
              apiUrl: deps.env.API_URL,
            }),
          })
          // A read-only missing-session response proves the route exists;
          // unlike tenant connectivity it detects a stale deployed API.
          const result = await client.delivery.sessions.currentAuthorization(
            config.organizationId,
            'hses_capability_probe',
            'iss_capability_probe',
            { signal: AbortSignal.timeout(15000) }
          )
          return result.error?.code ?? null
        })
      const authorizationCode = await probeAuthorizationRoute()
      const authorizationAvailable =
        authorizationCode === null ||
        authorizationCode === 'projects/harness-session-not-found'
      checks.push({
        name: 'session authorization route',
        status: authorizationAvailable ? 'ok' : 'failed',
        ...(!authorizationAvailable ? { detail: authorizationCode } : {}),
      })
      if (!authorizationAvailable)
        return {
          checks,
          ready: false,
          summary:
            authorizationCode === 'projects/not-found'
              ? 'not ready: deployed Projects API lacks session authorization; deploy a compatible API build'
              : 'not ready: session authorization probe failed',
        }

      const profile = config.profile ?? 'full'
      const writeScope = hasWriteScope(config)
      checks.push({
        name: 'write scope',
        status: writeScope ? 'ok' : 'failed',
        ...(!writeScope ? { detail: 'projects:write' } : {}),
      })
      const capability: DoctorCapability =
        !writeScope || profile === 'reader'
          ? 'connected-read-only'
          : profile === 'worker' || profile === 'minimal'
            ? 'connected-worker'
            : 'tracking-ready'
      checks.push({ name: 'capability', status: capability })
      if (capability === 'tracking-ready')
        return { checks, ready: true, summary: 'ready (tracking-ready)' }
      const reason =
        capability === 'connected-worker'
          ? `${profile} profile cannot create Issues/Runs; root implementation needs full or orchestrator`
          : profile === 'reader'
            ? 'reader profile exposes read-only tools'
            : 'projects:write scope is missing'
      return {
        checks,
        ready: false,
        summary: `connected (${capability}): ${reason}`,
      }
    }
    if (remote.authFailed) {
      checks.push({
        name: 'token exchange',
        status: 'failed',
        detail: remote.code,
      })
      checks.push({ name: 'Projects API', status: 'skipped' })
      checks.push({ name: 'tenant', status: 'skipped' })
      return {
        checks,
        ready: false,
        summary: `not ready: service-token exchange failed (${remote.code})`,
      }
    }
    checks.push({ name: 'token exchange', status: 'ok' })
    if (remote.tenantMissing) {
      checks.push({ name: 'Projects API', status: 'ok' })
      checks.push({ name: 'tenant', status: 'failed', detail: remote.code })
      return {
        checks,
        ready: false,
        summary: `not ready: organization has no Projects tenant (${remote.code})`,
      }
    }
    checks.push({
      name: 'Projects API',
      status: 'failed',
      detail: remote.code,
    })
    checks.push({ name: 'tenant', status: 'skipped' })
    return {
      checks,
      ready: false,
      summary: `not ready: Projects API unreachable (${remote.code})`,
    }
  } catch {
    checks.push({ name: 'token exchange', status: 'failed' })
    checks.push({ name: 'Projects API', status: 'skipped' })
    checks.push({ name: 'tenant', status: 'skipped' })
    return { checks, ready: false, summary: 'not ready: remote check failed' }
  }
}

export function formatDoctor(result: DoctorResult): string {
  const lines = ['Projects MCP doctor', '']
  for (const check of result.checks) {
    const label = `${check.name} ${'.'.repeat(Math.max(2, 26 - check.name.length))} ${check.status}`
    lines.push(
      check.detail && check.status !== 'ok'
        ? `${label} (${check.detail})`
        : label
    )
  }
  lines.push('', result.summary)
  return lines.join('\n')
}
